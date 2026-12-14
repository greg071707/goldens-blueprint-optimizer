// GW Oil Industry on mod.io. Mode from oil-mod/request.json: "find" lists candidate listings; "release" uploads.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const token = process.env.MODIO_WRITE_TOKEN;
const auth = { Accept: "application/json", Authorization: `Bearer ${token}` };
const req = JSON.parse(fs.readFileSync("oil-mod/request.json", "utf8"));
const out = [];
async function get(url) {
  const r = await fetch(`${BASE}${url}`, { headers: auth });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${r.status} ${JSON.stringify(j.error || j)}`);
  return j;
}
const brief = (m) => ({ id: m.id, name: m.name, name_id: m.name_id, url: m.profile_url, by: m.submitted_by?.username, visible: m.visible, status: m.status,
  added: new Date(m.date_added * 1000).toISOString(), updated: new Date(m.date_updated * 1000).toISOString(), summary: m.summary,
  file: m.modfile?.filename, version: m.modfile?.version, tags: (m.tags || []).map((t) => t.name), logo: m.logo?.original });
if (req.mode === "find") {
  const me = await get("/me");
  out.push({ me: me.username, id: me.id });
  try { const mine = await get("/me/mods?game_id=264&_limit=100"); out.push({ mine: mine.data.map(brief) }); } catch (e) { out.push({ mineError: String(e) }); }
  for (const q of ["oil", "diesel", "crude", "Golden"]) {
    try { const s = await get(`/games/264/mods?_q=${encodeURIComponent(q)}&_limit=100&_sort=-date_added`); out.push({ q, hits: s.data.filter((m) => /oil|diesel|crude|golden|gw/i.test(m.name)).map(brief) }); }
    catch (e) { out.push({ q, error: String(e) }); }
  }
  if (req.id) { const m = await get(`/games/264/mods/${req.id}`); out.push({ target: brief(m), description: m.description, media: m.media }); }
}
fs.writeFileSync("oil-mod/result.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2).slice(0, 4000));
