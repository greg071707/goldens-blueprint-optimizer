// Release a new GW Oil Industry version on the existing listing (oil-mod/request.json: {mode:"release", id, version, changelog})
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const auth = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const req = JSON.parse(fs.readFileSync("oil-mod/request.json", "utf8"));
const id = req.id;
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
if (!req.skipFile) await step("file " + req.version, async () => {
  const f = new FormData();
  f.append("filedata", blob(req.zip), req.zip.split("/").pop());
  f.append("version", req.version);
  f.append("changelog", req.changelog);
  f.append("active", "true");
  const j = await call("POST", `/games/264/mods/${id}/files`, f);
  log.push("  file id " + j.id);
});
await step("details", () => call("PUT", `/games/264/mods/${id}`, form({ name: req.name, summary: req.summary,
  description: fs.readFileSync("oil-mod/description.html", "utf8") }), { "Content-Type": "application/x-www-form-urlencoded" }));
if (!req.skipFile) await step("logo", () => { const f = new FormData(); f.append("logo", blob("oil-mod/img/logo.jpg"), "logo.jpg"); return call("POST", `/games/264/mods/${id}/media`, f); });
if (req.deleteImages?.length) await step("delete old images", () => {
  const p = new URLSearchParams(); req.deleteImages.forEach((n) => p.append("images[]", n));
  return call("DELETE", `/games/264/mods/${id}/media`, p, { "Content-Type": "application/x-www-form-urlencoded" });
});
if (req.images?.length) await step("gallery", () => {
  const f = new FormData();
  req.images.forEach((p, i) => f.append("image" + (i + 1), blob(p), p.split("/").pop()));
  return call("POST", `/games/264/mods/${id}/media`, f);
});
if (req.removeTags?.length) await step("remove tags", () => {
  const p = new URLSearchParams(); req.removeTags.forEach((t) => p.append("tags[]", t));
  return call("DELETE", `/games/264/mods/${id}/tags`, p, { "Content-Type": "application/x-www-form-urlencoded" });
});
if (req.addTags?.length) await step("add tags", () => {
  const p = new URLSearchParams(); req.addTags.forEach((t) => p.append("tags[]", t));
  return call("POST", `/games/264/mods/${id}/tags`, p, { "Content-Type": "application/x-www-form-urlencoded" });
});
const m = await call("GET", `/games/264/mods/${id}`);
log.push(`now: ${m.name} | file ${m.modfile?.filename} v${m.modfile?.version} | tags ${(m.tags || []).map((t) => t.name).join(",")} | images ${(m.media?.images || []).length}`);
console.log(log.join("\n"));
fs.writeFileSync("oil-mod/release-result.txt", log.join("\n") + "\n");
if (log.some((l) => l.startsWith("FAILED"))) process.exit(1);
