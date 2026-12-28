// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Deletes bot-account copies whose time is up. The delete time is read from the copy's own
// description ("deleted automatically at ... UTC"), so items without that notice (older permanent
// copies, copies set to never expire, anything else on the bot account) are never touched.
// Env: MODIO_WRITE_TOKEN (bot), MODIO_API_BASE.
import { deleteMod, expiryFromDescription } from "./modio-publish.mjs";

const BASE = (process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1").replace(/\/+$/, "");
export function overdue(mods, nowMs = Date.now()) {
  return mods.filter((m) => {
    const at = expiryFromDescription(m.description);
    return m.status !== 3 && at && at.getTime() <= nowMs;
  });
}

async function main() {
  const token = process.env.MODIO_WRITE_TOKEN;
  const mods = [];
  for (let offset = 0; ; offset += 100) {
    const r = await fetch(`${BASE}/me/mods?game_id=264&_limit=100&_offset=${offset}`, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`mod.io /me/mods: ${r.status}`);
    const j = await r.json();
    mods.push(...j.data);
    if (j.data.length < 100) break;
  }
  const due = overdue(mods);
  // One item mod.io refuses must not stop the rest from being deleted; the run still fails at the end so it shows up red.
  const failed = [];
  for (const m of due) {
    try { await deleteMod({ id: m.id, token }); console.log(`Deleted ${m.id} ${m.name}`); }
    catch (e) { failed.push(m.id); console.error(e.message); }
  }
  console.log(`${due.length} overdue of ${mods.length} items on the bot account, ${due.length - failed.length} deleted.`);
  if (failed.length) throw new Error(`Could not delete ${failed.length}: ${failed.join(", ")}`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) main().catch((e) => { console.error(e); process.exitCode = 1; });
