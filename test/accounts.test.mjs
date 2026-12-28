// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { seal, open } from "../tools/token-box.mjs";
import { parseOptions, publishAccount } from "../tools/optimize-request.mjs";
import { publish, descriptionHtml, deleteMod, EXPIRY_MARK, expiryFromDescription } from "../tools/modio-publish.mjs";
import { waitMs } from "../tools/expire.mjs";
import { overdue } from "../tools/sweep-expired.mjs";
import worker from "../relay/worker.js";

const KEY = Buffer.alloc(32, 7).toString("base64");
const original = { name: "Dune Crawler Mk2", author: "PhantomWolf105", url: "https://mod.io/g/spaceengineers/m/dune-crawler-mk2", tags: ["Blueprint"], logoUrl: "https://img/logo.png" };
const stats = { mode: "vanilla", before: { blocks: 10, pcu: 10, mass: 10 }, after: { blocks: 9, pcu: 9, mass: 9 }, perPass: { conveyors: { replaced: 3, added: 1 } }, warnings: [] };

test("a sealed token opens only with the right key, and not once expired", async () => {
  const s = await seal(KEY, "player-token", Date.now() / 1000 + 60);
  assert.doesNotMatch(s, /player-token/);
  assert.equal(await open(KEY, s), "player-token");
  await assert.rejects(open(Buffer.alloc(32, 8).toString("base64"), s), /Sign in again/);
  await assert.rejects(open(KEY, s.slice(0, -4) + "AAAA"), /Sign in again/);
  await assert.rejects(open(KEY, await seal(KEY, "t", 1)), /expired/);
});

test("publishAccount uses the bot token unless the player signed in", async () => {
  assert.deepEqual(await publishAccount("", KEY, "BOT"), { mine: false, token: "BOT" });
  const s = await seal(KEY, "MINE", 0);
  assert.deepEqual(await publishAccount(s, KEY, "BOT"), { mine: true, token: "MINE" });
  await assert.rejects(publishAccount(s, "", "BOT"), /isn't switched on/);
});

test("hidden is an option only when asked for", () => {
  assert.equal(parseOptions('{"hidden":true}').hidden, true);
  assert.equal(parseOptions('{"hidden":"yes"}').hidden, false);
});

test("publish can upload hidden, reports the new item early, and the description has the one-hour notice", async () => {
  let created, form;
  const fetchImpl = async (url, init = {}) => {
    if (url === original.logoUrl) return new Response(new Uint8Array([1]));
    if (url.endsWith("/mods")) { form = init.body; return Response.json({ id: 42, profile_url: "https://mod.io/x" }, { status: 201 }); }
    return Response.json({ id: 7 }, { status: 201 });
  };
  const expiresAt = "2026-12-05T08:00:00.000Z";
  await publish({ xml: "<x/>", original, requester: "Greg", stats, token: "T", visible: false, expiresAt, onCreated: (m) => (created = m.id), fetchImpl });
  assert.equal(created, 42);
  assert.equal(form.get("visible"), "0");
  assert.match(form.get("description"), new RegExp(EXPIRY_MARK));
  assert.match(form.get("description"), /2026-12-05 08:00 UTC/);
  assert.doesNotMatch(descriptionHtml(original, "Greg", stats), new RegExp(EXPIRY_MARK));
});

test("deleteMod sends DELETE and treats an item that's already gone as done", async () => {
  const seen = [];
  await deleteMod({ id: 5, token: "T", fetchImpl: async (u, i) => (seen.push([u, i.method, i.headers]), new Response(null, { status: 204 })) });
  assert.match(seen[0][0], /\/games\/264\/mods\/5$/);
  assert.equal(seen[0][1], "DELETE");
  // mod.io answers 415 to a DELETE without this header (the sweep failed every run from 2026-12-06 until it was added).
  assert.equal(seen[0][2]["Content-Type"], "application/x-www-form-urlencoded");
  assert.equal(await deleteMod({ id: 5, token: "T", fetchImpl: async () => new Response(null, { status: 404 }) }), true);
  await assert.rejects(deleteMod({ id: 5, token: "T", fetchImpl: async () => Response.json({ error: { message: "no" } }, { status: 403 }) }), /refused to delete/);
});

test("the run waits out a player's own copy, deletes half-made items at once, and leaves bot / never copies alone", () => {
  const now = Date.parse("2026-12-05T07:00:00Z");
  assert.equal(waitMs({ modId: 1, status: "published", account: "player", expiresAt: "2026-12-05T08:00:00Z" }, now), 3600000);
  assert.equal(waitMs({ modId: 1, status: "published", account: "player", expiresAt: null }, now), null);
  assert.equal(waitMs({ modId: 1, status: "published", account: "bot", expiresAt: "2026-12-05T08:00:00Z" }, now), null);
  assert.equal(waitMs({ modId: 1, status: "failed" }, now), 0);
  assert.equal(waitMs({ status: "preview" }, now), null);
});

test("the delete time round-trips through the description", () => {
  const d = descriptionHtml(original, "Greg", stats, "2026-12-06T09:30:00.000Z");
  assert.equal(expiryFromDescription(d).toISOString(), "2026-12-06T09:30:00.000Z");
  assert.equal(expiryFromDescription(descriptionHtml(original, "Greg", stats)), null);
});

test("the sweep only picks copies whose written delete time has passed", () => {
  const now = Date.parse("2026-12-05T09:00:00Z");
  const at = (iso) => descriptionHtml(original, "Greg", stats, iso);
  const mods = [
    { id: 1, status: 1, description: at("2026-12-05T08:59:00Z") },
    { id: 2, status: 1, description: at("2026-12-05T10:00:00Z") },
    { id: 3, status: 1, description: "permanent copy, deleted automatically someday" },
    { id: 4, status: 3, description: at("2026-12-01T00:00:00Z") },
  ];
  assert.deepEqual(overdue(mods, now).map((m) => m.id), [1]);
});

test("expiry choices: 1 hour by default, up to never; junk falls back to 1 hour", () => {
  assert.equal(parseOptions("{}").expireMinutes, 60);
  assert.equal(parseOptions('{"expireMinutes":0}').expireMinutes, 0);
  assert.equal(parseOptions('{"expireMinutes":10080}').expireMinutes, 10080);
  assert.equal(parseOptions('{"expireMinutes":5}').expireMinutes, 60);
});

// ---- relay ----
const env = { ALLOWED_ORIGIN: "https://greg071707.github.io", GITHUB_REPO: "o/r", GITHUB_TOKEN: "G", MODIO_API_KEY: "K", TOKEN_KEY: KEY };
const post = (body, e = env) => worker.fetch(new Request("https://relay/", { method: "POST", headers: { Origin: "https://greg071707.github.io", "CF-Connecting-IP": String(Math.random()) }, body: JSON.stringify(body) }), e);

test("relay: sign-in is off until both secrets are set", async () => {
  const r = await post({ action: "login-email", email: "a@b.co" }, { ...env, TOKEN_KEY: "" });
  assert.equal(r.status, 503);
  const g = await worker.fetch(new Request("https://relay/"), env);
  assert.equal((await g.json()).accounts, true);
});

test("relay: email code sign-in returns a sealed token and the username, never the raw token", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? String(init.body) : "" });
    if (String(url).endsWith("/oauth/emailrequest")) return Response.json({ code: 200 });
    if (String(url).endsWith("/oauth/emailexchange")) return Response.json({ code: 200, access_token: "RAW-TOKEN", date_expires: Date.now() / 1000 + 999 });
    if (String(url).endsWith("/me")) return Response.json({ username: "Tester" });
    throw new Error(url);
  });
  assert.equal((await post({ action: "login-email", email: "a@b.co" })).status, 200);
  assert.match(calls[0].body, /api_key=K/);
  assert.match(calls[0].body, /email=a%40b.co/);
  const r = await post({ action: "login-code", code: "ab12c" });
  const text = await r.text();
  assert.equal(r.status, 200);
  assert.doesNotMatch(text, /RAW-TOKEN/);
  const j = JSON.parse(text);
  assert.equal(j.username, "Tester");
  assert.equal(await open(KEY, j.account), "RAW-TOKEN");
  assert.match(calls[1].body, /security_code=AB12C/);
});

test("relay: publish passes the sealed sign-in to the workflow and refuses a bad one", async (t) => {
  let dispatched;
  t.mock.method(globalThis, "fetch", async (url, init) => { dispatched = JSON.parse(init.body); return new Response(null, { status: 204 }); });
  const account = await seal(KEY, "RAW", Date.now() / 1000 + 999);
  const base = { action: "publish", id: "ABC", link: "https://mod.io/g/spaceengineers/m/x", player: "P", options: { hidden: true } };
  const r = await post({ ...base, account });
  assert.equal(r.status, 200);
  assert.equal(dispatched.inputs.account, account);
  assert.match(dispatched.inputs.options, /"hidden":true/);
  const bad = await post({ ...base, account: "nope" });
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).signIn, true);
  dispatched = null;
  assert.equal((await post({ ...base })).status, 200);
  assert.equal(dispatched.inputs.account, undefined);
});
