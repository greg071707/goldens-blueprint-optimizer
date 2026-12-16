// Creates the GW Plane Parts listing on mod.io from the Golden's Wasteland bot account (plane-mod/request.json),
// or with {mode:"release", id} uploads a new file and refreshes the listing. Result: plane-mod/result.txt
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const auth = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const req = JSON.parse(fs.readFileSync("plane-mod/request.json", "utf8"));
const log = [];
async function call(method, url, body, extra = {}) {
  const r = await fetch(`${BASE}${url}`, { method, headers: { ...auth, ...extra }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(j.error || j)}`);
  return j;
}
const form = (o) => new URLSearchParams(o);
const blob = (p) => new Blob([fs.readFileSync(p)]);
const step = async (name, fn) => { try { await fn(); log.push("ok " + name); } catch (e) { log.push("FAILED " + name + ": " + e.message); } };
const description = fs.readFileSync("plane-mod/description.html", "utf8");
let id = req.id;
try {
  if (req.mode === "create") {
    if (fs.existsSync("plane-mod/published.json")) throw new Error("already created: " + fs.readFileSync("plane-mod/published.json", "utf8"));
    const f = new FormData();
    f.append("logo", blob("plane-mod/img/logo.jpg"), "logo.jpg");
    f.append("name", req.name);
    f.append("summary", req.summary);
    f.append("description", description);
    f.append("visible", "1");
    for (const t of req.tags) f.append("tags[]", t);
    const m = await call("POST", "/games/264/mods", f);
    id = m.id;
    log.push(`ok created ${m.id} ${m.profile_url}`);
    fs.writeFileSync("plane-mod/published.json", JSON.stringify({ id: m.id, url: m.profile_url, time: new Date().toISOString() }, null, 1) + "\n");
  } else {
    await step("details", () => call("PUT", `/games/264/mods/${id}`, form({ name: req.name, summary: req.summary, description }), { "Content-Type": "application/x-www-form-urlencoded" }));
    await step("logo", () => { const f = new FormData(); f.append("logo", blob("plane-mod/img/logo.jpg"), "logo.jpg"); return call("POST", `/games/264/mods/${id}/media`, f); });
  }
  await step("file " + req.version, async () => {
    const f = new FormData();
    f.append("filedata", blob(req.zip), req.zip.split("/").pop());
    f.append("version", req.version);
    f.append("changelog", req.changelog);
    f.append("active", "true");
    const j = await call("POST", `/games/264/mods/${id}/files`, f);
    log.push("  file id " + j.id);
  });
  if (req.images?.length) await step("gallery", () => {
    const f = new FormData();
    req.images.forEach((p, i) => f.append("image" + (i + 1), blob(p), p.split("/").pop()));
    return call("POST", `/games/264/mods/${id}/media`, f);
  });
  const m = await call("GET", `/games/264/mods/${id}`);
  log.push(`now: ${m.name} | ${m.profile_url} | visible ${m.visible} | file ${m.modfile?.filename} v${m.modfile?.version} | tags ${(m.tags || []).map((t) => t.name).join(",")} | images ${(m.media?.images || []).length}`);
} catch (e) { log.push("FAILED " + e.message); }
console.log(log.join("\n"));
fs.writeFileSync("plane-mod/result.txt", log.join("\n") + "\n");
if (log.some((l) => l.startsWith("FAILED"))) process.exit(1);
