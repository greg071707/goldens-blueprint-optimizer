// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Cloudflare Worker: lets the optimizer website start the "Optimize blueprint" workflow without
// players needing a GitHub account. The GitHub key lives here as a secret, never in the website.
//
// Settings (Worker → Settings → Variables and Secrets):
//   GITHUB_TOKEN    (secret)  fine-grained token: this repo only, permission "Actions: Read and write"
//   GITHUB_REPO     (text)    greg071707/goldens-blueprint-optimizer
//   ALLOWED_ORIGIN  (text)    https://greg071707.github.io
//   SERVER_PASSWORD (secret)  optional: players must type this (pin it in Discord)
//   LIMIT_PER_HOUR  (text)    optional, default 6 previews per player per hour (publishes: half that)
// For "Publish to my own mod.io account" (left off until both are set):
//   MODIO_API_KEY   (secret)  the bot account's mod.io API key (same as the repo secret)
//   TOKEN_KEY       (secret)  32 random bytes, base64; the SAME value as the repo secret TOKEN_KEY
//
// Player sign-in: the page sends the player's email, mod.io emails them a 5-digit code, the page
// sends the code back, and this Worker swaps it for the player's mod.io token. The token is sealed
// (AES-GCM with TOKEN_KEY) before it leaves here, so the browser and the public workflow inputs only
// ever hold the sealed text; only this Worker and the GitHub Action can open it. Nothing is stored.

const memHits = new Map();

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    // One address, or several separated by commas (so an old and a new address can both work).
    const origins = (env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
    const allowed = origins.includes(origin) ? origin : origins[0];
    const cors = { "Access-Control-Allow-Origin": allowed || "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" };
    const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method === "GET") return reply(200, { ok: true, service: "Golden's Wasteland optimizer relay", accounts: accountsOn(env) });
    if (request.method !== "POST") return reply(405, { error: "POST only" });
    if (allowed && origin !== allowed) return reply(403, { error: "Requests have to come from the optimizer website." });

    let b;
    try { b = await request.json(); } catch { return reply(400, { error: "Bad request." }); }
    const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
    const ip = request.headers.get("CF-Connecting-IP") || "?";
    const hour = Math.floor(Date.now() / 3600000);
    if (b.action === "login-email" || b.action === "login-code") {
      if (!accountsOn(env)) return reply(503, { error: "Publishing to your own mod.io account isn't switched on yet." });
      if (env.SERVER_PASSWORD && str(b.password, 100) !== env.SERVER_PASSWORD) return reply(403, { error: "Wrong server password. It's pinned in the Discord." });
      return b.action === "login-email" ? loginEmail(env, str(b.email, 120), ip, hour, reply) : loginCode(env, str(b.code, 10), ip, hour, reply);
    }
    const action = b.action === "publish" ? "publish" : "preview";
    const link = str(b.link, 300);
    if (!/^https:\/\/(www\.)?mod\.io\/g\/[\w-]+\/m\/[\w-]+/i.test(link)) return reply(400, { error: "That needs to be a mod.io blueprint link." });
    const player = str(b.player, 40);
    if (!player) return reply(400, { error: "Add your in-game name." });
    const options = JSON.stringify(b.options || {}).slice(0, 500);
    if (env.SERVER_PASSWORD && str(b.password, 100) !== env.SERVER_PASSWORD) return reply(403, { error: "Wrong server password. It's pinned in the Discord." });

    let id = str(b.id, 20).replace(/[^\w-]/g, "");
    if (action === "publish" && !id) return reply(400, { error: "Preview it first." });
    if (action === "preview") id = (Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 4)).toUpperCase();

    const base = Number(env.LIMIT_PER_HOUR || 6);
    const limit = action === "publish" ? Math.max(1, Math.floor(base / 2)) : base;
    let account = "";
    if (action === "publish" && b.account) {
      if (!accountsOn(env)) return reply(503, { error: "Publishing to your own mod.io account isn't switched on yet." });
      account = str(b.account, 4000);
      try { await openToken(env.TOKEN_KEY, account); } catch (e) { return reply(401, { error: e.message, signIn: true }); }
    }

    const keys = [`${action}:ip:${ip}`, `${action}:p:${player.toLowerCase()}`];
    for (const k of keys) if ((await getHits(env, k, hour)) >= limit) return reply(429, { error: `Slow down: max ${limit} ${action}s per hour. Try again later.` });

    const gh = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/optimize.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "goldens-wasteland-optimizer-relay", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { link, player, options, publish: action === "publish" ? "true" : "false", request_id: action === "publish" ? `${id}-pub` : id, ...(account ? { account } : {}) } }),
    });
    if (gh.status !== 204) {
      console.log("GitHub said", gh.status, await gh.text());
      return reply(502, { error: "The optimizer couldn't be started right now. Try again in a few minutes." });
    }
    for (const k of keys) await addHit(env, k, hour);
    return reply(200, { ok: true, id: action === "publish" ? `${id}-pub` : id });
  },
};

// ---- Player mod.io sign-in -------------------------------------------------------------------
const accountsOn = (env) => !!(env.MODIO_API_KEY && env.TOKEN_KEY);
const modioBase = (env) => (env.MODIO_API_BASE || "https://g-264.modapi.io/v1").replace(/\/+$/, "");

async function modio(env, path, form, token) {
  const r = await fetch(modioBase(env) + path, {
    method: form ? "POST" : "GET",
    headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

async function loginEmail(env, email, ip, hour, reply) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: "Type the email address of your mod.io account." });
  const keys = [`login:ip:${ip}`, `login:e:${email.toLowerCase()}`];
  for (const k of keys) if ((await getHits(env, k, hour)) >= 5) return reply(429, { error: "Too many sign-in codes asked for. Try again in an hour." });
  for (const k of keys) await addHit(env, k, hour);
  const r = await modio(env, "/oauth/emailrequest", { api_key: env.MODIO_API_KEY, email });
  if (!r.ok) {
    console.log("mod.io emailrequest", r.status, JSON.stringify(r.j));
    return reply(502, { error: "mod.io didn't send a code. Check the email address and try again." });
  }
  return reply(200, { ok: true });
}

async function loginCode(env, code, ip, hour, reply) {
  if (!/^[A-Za-z0-9]{5}$/.test(code)) return reply(400, { error: "Type the 5-character code from the mod.io email." });
  const k = `code:ip:${ip}`;
  if ((await getHits(env, k, hour)) >= 10) return reply(429, { error: "Too many tries. Try again in an hour." });
  await addHit(env, k, hour);
  const r = await modio(env, "/oauth/emailexchange", { api_key: env.MODIO_API_KEY, security_code: code.toUpperCase() });
  if (!r.ok || !r.j.access_token) return reply(400, { error: "That code didn't work. Codes only last 15 minutes and work once; ask for a new one." });
  const token = r.j.access_token;
  const expires = Number(r.j.date_expires) || Math.floor(Date.now() / 1000) + 30 * 86400;
  const me = await modio(env, "/me", null, token);
  const username = me.ok ? String(me.j.username || "").slice(0, 60) : "";
  return reply(200, { ok: true, account: await sealToken(env.TOKEN_KEY, token, expires), username, expires });
}

// Same format as tools/token-box.mjs (keep them in step): base64url(IV | AES-GCM(JSON {t, e})).
const toB64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const aesKey = (secret, usage) => crypto.subtle.importKey("raw", Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)), "AES-GCM", false, [usage]);

async function sealToken(secret, token, expires) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret, "encrypt"), new TextEncoder().encode(JSON.stringify({ t: token, e: expires }))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return toB64u(out);
}

async function openToken(secret, sealed) {
  let o;
  try {
    const all = fromB64u(sealed);
    o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await aesKey(secret, "decrypt"), all.slice(12))));
  } catch { throw new Error("Your mod.io sign-in couldn't be read. Sign in again."); }
  if (!o || !o.t) throw new Error("Your mod.io sign-in couldn't be read. Sign in again.");
  if (o.e && o.e < Date.now() / 1000) throw new Error("Your mod.io sign-in has expired. Sign in again.");
  return o.t;
}

async function getHits(env, key, hour) {
  if (env.RATE) return Number((await env.RATE.get(`${key}:${hour}`)) || 0);
  const e = memHits.get(key);
  return e && e.hour === hour ? e.n : 0;
}
async function addHit(env, key, hour) {
  const n = (await getHits(env, key, hour)) + 1;
  if (env.RATE) await env.RATE.put(`${key}:${hour}`, String(n), { expirationTtl: 7200 });
  else memHits.set(key, { hour, n });
}
