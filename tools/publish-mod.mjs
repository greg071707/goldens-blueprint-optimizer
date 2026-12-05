// Publishes the GW Tank Tracks mod (tank-example/mod/*.zip) to mod.io from the Golden's Wasteland bot account.
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const DIR = "tank-example/mod";
const token = process.env.MODIO_WRITE_TOKEN;
const key = process.env.MODIO_API_KEY;

async function call(url, form, method = "POST") {
  const r = await fetch(url, { method, headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, body: form });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`mod.io refused ${url.replace(BASE, "")}: ${r.status} ${body?.error?.message || ""} ${JSON.stringify(body?.error?.errors || {})}`);
  return body;
}

async function main() {
  if (!token) throw new Error("MODIO_WRITE_TOKEN missing");
  const tagsRes = await (await fetch(`${BASE}/games/264/tags?api_key=${key}`, { headers: { Accept: "application/json" } })).json();
  const all = (tagsRes.data || []).flatMap((c) => (c.tags || []).map((t) => ({ cat: c.name, tag: t })));
  console.log("Game tags:", all.map((t) => `${t.cat}:${t.tag}`).join(", "));
  const want = ["mod", "block", "blocks", "functional", "npc", "vehicle", "vehicles"];
  const tags = all.filter((t) => want.includes(t.tag.toLowerCase())).map((t) => t.tag).filter((t) => t.toLowerCase() !== "npc");
  console.log("Using tags:", tags);
  const game = await (await fetch(`${BASE}/games/264?api_key=${key}`, { headers: { Accept: "application/json" } })).json();
  const platforms = (game.platforms || []).map((p) => p.platform);
  console.log("Game platforms:", platforms);

  const f = new FormData();
  f.append("logo", new Blob([fs.readFileSync(path.join(DIR, "thumb.jpg"))]), "logo.jpg");
  f.append("name", "GW Tank Tracks");
  f.append("summary", "Tank track blocks for Golden's Wasteland: road wheels, drive sprockets, idlers and track links (large and small grid). Tanks turn with left/right on the GW server.");
  f.append("description", [
    "<p><b>GW Tank Tracks</b> adds original track blocks, made for the Golden's Wasteland server. Find them under <b>GW Tank Tracks</b> in the build menu.</p>",
    "<ul><li><b>Track Road Wheel</b> (1x1, 3x3): carries the weight, some drive.</li><li><b>Track Drive Sprocket</b> (1x1, 3x3): most of the pull.</li><li><b>Track Idler</b> (1x1, 3x3): no drive, holds the end of the track.</li><li><b>Track Links</b>: straight, curve and 45 degree pieces to wrap round the wheels.</li></ul>",
    "<p>All come in large and small grid, with left and right versions. Vanilla wheels are not changed.</p>",
    "<p><b>Driving:</b> track wheels can't steer. On the Golden's Wasteland server the GwTracks plugin drives each side from your left/right input (left stick on Xbox, A/D on PC), so the tank skids and turns on the spot. Put at least 2 track wheels on each side. In other worlds a track tank only drives forward and back.</p>",
    "<p><i>Test version 1.0. Report problems in the Golden's Wasteland Discord.</i></p>",
  ].join("\n"));
  f.append("visible", "1");
  for (const t of tags) f.append("tags[]", t);
  const mod = await call(`${BASE}/games/264/mods`, f);
  console.log("Created mod", mod.id, mod.profile_url);

  const zip = fs.readFileSync(path.join(DIR, "GW-Tank-Tracks-mod-1.0.zip"));
  const mk = (withPlatforms) => {
    const g = new FormData();
    g.append("filedata", new Blob([zip]), "GW-Tank-Tracks-mod-1.0.zip");
    g.append("version", "1.0");
    g.append("active", "true");
    if (withPlatforms) for (const p of platforms) g.append("platforms[]", p);
    return g;
  };
  let file;
  try { file = await call(`${BASE}/games/264/mods/${mod.id}/files`, mk(platforms.length > 0)); }
  catch (e) { console.log("With platforms failed:", e.message); file = await call(`${BASE}/games/264/mods/${mod.id}/files`, mk(false)); }
  console.log("File", file.id, "platforms", JSON.stringify(file.platforms || []));
  fs.writeFileSync(path.join(DIR, "published.json"), JSON.stringify({ id: mod.id, url: mod.profile_url, file: file.id, tags, platforms: file.platforms || [], time: new Date().toISOString() }, null, 1));
}

main().catch((e) => { console.error(e); fs.writeFileSync(path.join(DIR, "error.txt"), String(e)); process.exit(1); });
