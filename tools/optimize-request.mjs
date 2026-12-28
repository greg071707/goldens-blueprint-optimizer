// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Runs one optimizer request (GitHub Actions): downloads the blueprint, optimizes it, saves the
// preview to optimize/<id>.json, and with PUBLISH=true also publishes the copy to mod.io.
// Env: LINK, PLAYER, OPTIONS (JSON), PUBLISH, REQUEST_ID, MODIO_API_KEY, MODIO_WRITE_TOKEN,
//      ACCOUNT (the player's sealed mod.io sign-in, optional) + TOKEN_KEY to open it
import fs from "node:fs";
import path from "node:path";
import { fetchBlueprint } from "./fetch-blueprint.mjs";
import { publish, EXPIRE_MINUTES, EXPIRE_CHOICES, PLAYER_MAX_MINUTES } from "./modio-publish.mjs";
import { optimize } from "../optimizer/index.mjs";
import { open as openToken } from "./token-box.mjs";

export function parseOptions(raw) {
  let o = {};
  try { o = JSON.parse(raw || "{}") || {}; } catch { o = {}; }
  const kg = Number(o.targetKg);
  return {
    mode: o.mode === "goldens" ? "goldens" : "vanilla",
    conveyors: o.conveyors === true,
    platforms: o.platforms === true,
    combo: o.combo === true,
    armor: ["toHeavy", "toLight"].includes(o.armor) ? o.armor : undefined,
    targetKg: Number.isFinite(kg) && kg > 0 ? kg : undefined,
    concrete: ["concrete", "reinforced", "condensed"].includes(o.concrete) ? o.concrete : undefined,
    brass: o.brass === true,
    convertOld: o.convertOld === true,
    hidden: o.hidden === true,
    expireMinutes: EXPIRE_CHOICES.includes(Number(o.expireMinutes)) ? Number(o.expireMinutes) : EXPIRE_MINUTES,
  };
}

/** Which mod.io token publishes: the player's own (sealed by the relay) or the bot's. */
export async function publishAccount(sealed, key, botToken) {
  if (!sealed) return { mine: false, token: botToken };
  if (!key) throw new Error("Publishing to your own mod.io account isn't switched on yet.");
  const token = await openToken(key, sealed);
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${token}`);
  return { mine: true, token };
}

export const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) || "a player";

async function main() {
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const id = String(process.env.REQUEST_ID || Date.now()).replace(/[^\w-]/g, "").slice(0, 40);
  const outFile = path.join(ROOT, "optimize", `${id}.json`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const opts = parseOptions(process.env.OPTIONS);
  const player = cleanName(process.env.PLAYER);
  const record = { id, time: new Date().toISOString(), player, options: opts, status: "working" };
  const save = () => fs.writeFileSync(outFile, JSON.stringify(record, null, 1));
  try {
    const blockdata = JSON.parse(fs.readFileSync(path.join(ROOT, "blockdata.json"), "utf8"));
    const rules = JSON.parse(fs.readFileSync(path.join(ROOT, "optimizer-rules.json"), "utf8"));
    const bp = await fetchBlueprint(process.env.LINK);
    if (bp.source !== "mod.io") throw new Error("Only mod.io blueprints can be optimized.");
    Object.assign(record, { title: bp.title, author: bp.author, link: bp.url });
    const result = optimize(bp.xml, opts, blockdata, rules);
    record.stats = result.stats;
    record.status = "preview";
    if (process.env.PUBLISH === "true") {
      const changed = Object.values(result.stats.perPass).some((p) => p.changed || p.added);
      if (!changed) throw new Error("Nothing changed, so there is nothing new to publish.");
      const own = await publishAccount(process.env.ACCOUNT, process.env.TOKEN_KEY, process.env.MODIO_WRITE_TOKEN);
      record.account = own.mine ? "player" : "bot";
      record.hidden = own.mine && opts.hidden;
      if (own.mine && opts.expireMinutes > PLAYER_MAX_MINUTES) throw new Error("On your own mod.io account a copy can last up to 3 hours, or forever. Pick one of those.");
      record.expiresAt = opts.expireMinutes ? new Date(Date.now() + opts.expireMinutes * 60000).toISOString() : null;
      record.url = await publish({
        xml: result.xml,
        original: { name: bp.title, author: bp.author, url: bp.url, tags: bp.tags, logoUrl: bp.logoOriginal },
        requester: player,
        stats: result.stats,
        token: own.token,
        visible: !record.hidden,
        expiresAt: record.expiresAt,
        onCreated: (mod) => { record.modId = mod.id; },
      });
      record.status = "published";
    }
  } catch (e) {
    record.status = "failed";
    record.error = e.message;
    console.error(e);
  }
  save();
  console.log(JSON.stringify({ id, status: record.status, url: record.url, error: record.error }));
  if (record.status === "failed") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main();
