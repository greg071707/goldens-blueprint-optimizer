// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Deletes a copy on a player's own mod.io account once its time is up. Runs as the last step of
// the same "Optimize blueprint" run, so the player's sealed sign-in never has to be stored anywhere.
// Bot-account copies are deleted by tools/sweep-expired.mjs instead.
// A copy whose publish failed half way (item made, file not uploaded) is deleted straight away.
// Env: REQUEST_ID, ACCOUNT + TOKEN_KEY (player's account) or MODIO_WRITE_TOKEN (bot).
import fs from "node:fs";
import path from "node:path";
import { deleteMod } from "./modio-publish.mjs";
import { publishAccount } from "./optimize-request.mjs";

/** ms to wait before deleting, or null when this run shouldn't delete it (never expires, or a
 *  bot-account copy, which the scheduled sweep deletes from the time in its description). */
export function waitMs(record, now = Date.now()) {
  if (!record?.modId) return null;
  if (record.status !== "published") return 0;
  if (!record.expiresAt || record.account !== "player") return null;
  return Math.max(0, new Date(record.expiresAt).getTime() - now);
}

async function main() {
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const id = String(process.env.REQUEST_ID || "").replace(/[^\w-]/g, "").slice(0, 40);
  const file = path.join(ROOT, "optimize", `${id}.json`);
  if (!id || !fs.existsSync(file)) return console.log("No result file; nothing to delete.");
  const record = JSON.parse(fs.readFileSync(file, "utf8"));
  const wait = waitMs(record);
  if (wait == null) return console.log("Nothing for this run to delete (not published, never expires, or the scheduled sweep handles it).");
  console.log(`Deleting mod.io item ${record.modId} in ${Math.round(wait / 60000)} min.`);
  await new Promise((r) => setTimeout(r, wait));
  const { token } = await publishAccount(process.env.ACCOUNT, process.env.TOKEN_KEY, process.env.MODIO_WRITE_TOKEN);
  for (let i = 0; ; i++) {
    try { await deleteMod({ id: record.modId, token }); break; }
    catch (e) { if (i >= 4) throw e; console.log(e.message, "- retrying"); await new Promise((r) => setTimeout(r, 30000)); }
  }
  record.deletedAt = new Date().toISOString();
  if (record.status === "published") record.status = "deleted";
  fs.writeFileSync(file, JSON.stringify(record, null, 1));
  console.log(`Deleted ${record.modId}.`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exitCode = 1; });
