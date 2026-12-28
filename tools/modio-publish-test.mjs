// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// One-off test (plan Task 0): can the bot account publish a Space Engineers blueprint through the mod.io API?
// Downloads a public mod.io blueprint with the read key, re-uploads it unchanged as a HIDDEN mod named
// "TEST - <name>" with the bot's write token, and prints the new mod's URL.
// Usage: node tools/modio-publish-test.mjs <mod.io blueprint link>
// Env: MODIO_API_KEY (read), MODIO_WRITE_TOKEN (bot account, write), MODIO_API_BASE (optional)
import { createRequire } from "node:module";
import { modioBase, modioGameId, modioDownloadMod, extractBlueprint } from "./fetch-blueprint.mjs";
const require = createRequire(import.meta.url);
const GWP = require("../pricing.cjs");

const UA = { "User-Agent": "goldens-wasteland-optimizer/0.1" };

// Reads use the read-only API key if set, otherwise the bot's token (Bearer).
function readAuth() {
  const key = process.env.MODIO_API_KEY;
  return key ? { q: `api_key=${encodeURIComponent(key)}`, h: {} } : { q: "", h: { Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` } };
}
async function readJSON(url) {
  const r = await fetch(url, { headers: { ...UA, Accept: "application/json", ...readAuth().h } });
  if (!r.ok) throw new Error(`${r.status} from ${url.replace(/api_key=[^&]+/, "api_key=***")}`);
  return r.json();
}

async function writeForm(url, form, token) {
  const r = await fetch(url, { method: "POST", headers: { ...UA, Accept: "application/json", Authorization: `Bearer ${token}` }, body: form });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!r.ok) {
    const msg = body?.error ? `${body.error.code} ${body.error.message} ${JSON.stringify(body.error.errors || {})}` : String(text).slice(0, 500);
    throw new Error(`mod.io refused ${url.replace(modioBase(), "")}: ${r.status} ${msg}`);
  }
  return body;
}

async function main() {
  const rawLink = process.argv[2];
  const key = process.env.MODIO_API_KEY, token = process.env.MODIO_WRITE_TOKEN;
  if (!rawLink) throw new Error("Pass a mod.io blueprint link.");
  if (!token) throw new Error("Missing MODIO_WRITE_TOKEN (the bot account's OAuth token with write access).");
  const link = GWP.parseLink(rawLink);
  if (!link || link.kind !== "modio") throw new Error("Not a mod.io link.");

  const base = modioBase();
  const a = readAuth();
  const gid = key ? await modioGameId(link.game, key) : (await readJSON(`${base}/games?name_id=${encodeURIComponent(link.game)}`)).data[0].id;
  const j = await readJSON(`${base}/games/${gid}/mods?${a.q}&name_id=${encodeURIComponent(link.slug)}`);
  const mod = j.data && j.data[0];
  if (!mod) throw new Error("Original not found (private, hidden or unapproved?).");
  console.log(`Original: "${mod.name}" by ${mod.submitted_by?.username} (${mod.profile_url})`);
  console.log(`Original tags: ${(mod.tags || []).map((t) => t.name).join(", ") || "(none)"}`);

  let zipBuf;
  if (key) zipBuf = await modioDownloadMod(gid, mod, key);
  else {
    const r = await fetch(mod.modfile.download.binary_url, { headers: { ...UA, ...a.h }, redirect: "follow" });
    if (!r.ok) throw new Error(`Blueprint download failed (${r.status})`);
    zipBuf = Buffer.from(await r.arrayBuffer());
  }
  await extractBlueprint(zipBuf); // sanity: it really is a blueprint
  const logoUrl = mod.logo?.original || mod.logo?.thumb_1280x720;
  if (!logoUrl) throw new Error("Original has no logo to reuse.");
  const logoRes = await fetch(logoUrl, { headers: UA });
  if (!logoRes.ok) throw new Error(`Logo download failed (${logoRes.status})`);
  const logoBuf = Buffer.from(await logoRes.arrayBuffer());
  const logoExt = (logoUrl.match(/\.(png|jpe?g|gif)(\?|$)/i) || [, "png"])[1];

  // 1) create the mod (hidden)
  const f1 = new FormData();
  f1.append("logo", new Blob([logoBuf]), `logo.${logoExt}`);
  f1.append("name", `TEST - ${mod.name}`.slice(0, 50));
  f1.append("summary", `Upload test for the Golden's Wasteland optimizer. Original: ${mod.profile_url}`.slice(0, 250));
  f1.append("description", `<p>Upload test only. Original build: <a href="${mod.profile_url}">${mod.name}</a> by ${mod.submitted_by?.username}. Will be deleted.</p>`);
  f1.append("visible", "0");
  for (const t of mod.tags || []) f1.append("tags[]", t.name);
  const created = await writeForm(`${base}/games/${gid}/mods`, f1, token);
  console.log(`Created mod id ${created.id}: ${created.profile_url}`);

  // 2) attach the blueprint file (same zip the original uses)
  const f2 = new FormData();
  f2.append("filedata", new Blob([zipBuf]), "blueprint.zip");
  f2.append("version", "1.0");
  f2.append("active", "true");
  const file = await writeForm(`${base}/games/${gid}/mods/${created.id}/files`, f2, token);
  console.log(`Uploaded file id ${file.id} (${file.filesize} bytes)`);
  console.log(`RESULT: OK ${created.profile_url} (hidden; set it to public to test on console, then delete it)`);
}

main().catch((e) => { console.error(`RESULT: FAILED ${e.message}`); process.exit(1); });
