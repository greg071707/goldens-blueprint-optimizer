// Uploads GW Tank Tracks mod 1.2 and the rebuilt example tank as new file versions, and refreshes both descriptions.
import fs from "node:fs";
import JSZip from "jszip";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const token = process.env.MODIO_WRITE_TOKEN;
const auth = { Accept: "application/json", Authorization: `Bearer ${token}` };
const log = [];
async function post(url, body, extra = {}) {
  const r = await fetch(`${BASE}${url}`, { method: "POST", headers: { ...auth, ...extra }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${r.status} ${JSON.stringify(j.error || j)}`);
  return j;
}
async function put(url, params) {
  const r = await fetch(`${BASE}${url}`, { method: "PUT", headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${r.status} ${JSON.stringify(j.error || j)}`);
  return j;
}
async function file(modId, buf, name, version, changelog) {
  const f = new FormData();
  f.append("filedata", new Blob([buf]), name);
  f.append("version", version);
  f.append("changelog", changelog);
  f.append("active", "true");
  const j = await post(`/games/264/mods/${modId}/files`, f);
  log.push(`file ${j.id} on ${modId} v${version}`);
}
const mod = JSON.parse(fs.readFileSync("tank-example/mod/published.json", "utf8")).id;
const ex = JSON.parse(fs.readFileSync("tank-example/tracks/published.json", "utf8")).id;
await file(mod, fs.readFileSync("tank-example/mod/GW-Tank-Tracks-mod-1.2.zip"), "GW-Tank-Tracks-mod-1.2.zip", "1.2",
  "Track links round every wheel rim roll with the wheel; cosmetic track guard over the top and ends. Separate track link blocks removed.");
await put(`/games/264/mods/${mod}`, { description: fs.readFileSync("tank-example/mod/description.html", "utf8"),
  summary: "Tank tracks for Golden's Wasteland: road wheel pieces with the track belt built in, plus sprocket and idler ends. Tanks turn with left/right on the GW server." });
log.push(`description ${mod}`);
const zip = new JSZip();
zip.file("bp.sbc", fs.readFileSync("tank-example/tracks/bp.sbc", "utf8"));
await file(ex, await zip.generateAsync({ type: "uint8array" }), "blueprint.zip", "1.2", "Uses GW Tank Tracks 1.2 wheel pieces (rolling tread), no link blocks.");
const rep = JSON.parse(fs.readFileSync("tank-example/tracks/report.json", "utf8"));
const desc = fs.readFileSync("tank-example/tracks/description.html", "utf8");
await put(`/games/264/mods/${ex}`, { description: desc });
log.push(`description ${ex}`);
console.log(log.join("\n"));
fs.writeFileSync("tank-example/tracks/release-1.2.txt", log.join("\n") + "\n");
