// One-off for the GwTracks plugin: turns a mod.io tank blueprint into a GwTracks example.
// STEP=analyze writes tank-example/report.json; STEP=publish also publishes the converted copy from the bot account.
// GwTracks (server plugin) treats wheels with Steering OFF as track wheels: 2+ per side = tank.
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { fetchBlueprint } from "./fetch-blueprint.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "tank-example");
const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const kids = (el, name) => { const o = []; for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (!name || n.nodeName === name)) o.push(n); return o; };
const kid = (el, name) => kids(el, name)[0];
const txt = (el, name) => (kid(el, name)?.textContent || "").trim();
const typeOf = (el) => (el.getAttributeNS(XSI, "type") || el.getAttribute("xsi:type") || "").replace(/^MyObjectBuilder_/, "");

export function analyze(xml) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const grids = [];
  for (const g of Array.from(doc.getElementsByTagName("CubeGrid"))) {
    const blocks = kids(kid(g, "CubeBlocks") || g, "MyObjectBuilder_CubeBlock");
    const types = {};
    const wheels = [];
    for (const b of blocks) {
      const t = typeOf(b) || "CubeBlock";
      types[t] = (types[t] || 0) + 1;
      if (t === "MotorSuspension") {
        const m = kid(b, "Min");
        const fields = {};
        for (const c of kids(b)) if (!["Min", "BlockOrientation", "ColorMaskHSV", "ComponentContainer", "Toolbar"].includes(c.nodeName) && !kids(c).length) fields[c.nodeName] = c.textContent.trim();
        wheels.push({ min: m ? ["x", "y", "z"].map((k) => Number(m.getAttribute(k))) : null, orient: kid(b, "BlockOrientation")?.getAttribute("Forward") + "/" + kid(b, "BlockOrientation")?.getAttribute("Up"), fields });
      }
    }
    grids.push({ name: txt(g, "DisplayName"), size: txt(g, "GridSizeEnum"), isStatic: txt(g, "IsStatic"), blocks: blocks.length, types, wheels });
  }
  return { doc, grids };
}

/** Steering off on every wheel (GwTracks track wheels). keepFront: leave steering on the front-most row (half-track). */
export function convert(doc, { keepFront = false } = {}) {
  let changed = 0;
  for (const b of Array.from(doc.getElementsByTagName("MyObjectBuilder_CubeBlock"))) {
    if (typeOf(b) !== "MotorSuspension") continue;
    let s = kid(b, "Steering");
    if (!s) {
      // Put it where the game writes it (right after SteerAngle) to keep the file looking like the game's own.
      s = doc.createElement("Steering");
      const after = kid(b, "SteerAngle");
      if (after && after.nextSibling) b.insertBefore(s, after.nextSibling); else b.appendChild(s);
    }
    if (s.textContent.trim() !== "false") { s.textContent = "false"; changed++; }
  }
  return changed;
}

const BASE = (process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1").replace(/\/+$/, "");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function call(url, token, form) {
  const r = await fetch(url, { method: "POST", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, body: form });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`mod.io refused ${url.replace(BASE, "")}: ${r.status} ${body?.error?.message || ""} ${JSON.stringify(body?.error?.errors || {})}`);
  return body;
}

async function publishCopy(xml, bp, changed, wheels) {
  const token = process.env.MODIO_WRITE_TOKEN;
  if (!token) throw new Error("MODIO_WRITE_TOKEN missing");
  const logo = await fetch(bp.logoOriginal);
  if (!logo.ok) throw new Error(`Couldn't download the original picture (${logo.status})`);
  const f = new FormData();
  f.append("logo", new Blob([await logo.arrayBuffer()]), "logo.png");
  f.append("name", "Golden's Wasteland Tank template (GwTracks)");
  f.append("summary", `GwTracks example: copy of "${bp.title}" by ${bp.author} with all ${wheels} wheels set as track wheels, so it turns like a tank on the Golden's Wasteland server. All credit to the creator.`.slice(0, 250));
  f.append("description", [
    `<p><b>GwTracks example.</b> A copy of <a href="${esc(bp.url)}">${esc(bp.title)}</a> by <b>${esc(bp.author)}</b>, made for the Golden's Wasteland server. It is not the original; all credit for the design goes to them.</p>`,
    `<p><b>What changed:</b> Steering is turned off on all ${wheels} wheels (${changed} were still steering), so every wheel is a track wheel. Nothing else was changed.</p>`,
    `<p><b>How it drives on Golden's Wasteland:</b> the server's GwTracks plugin turns it like a tank. Forward and back drive as normal, and left/right (A/D or the controller's left stick) push one side forward and the other back. Standing still, it turns on the spot. No setup needed.</p>`,
    `<p><b>Optional:</b> sit in it and type <code>!tracks heavy</code>, <code>!tracks fast</code> or <code>!tracks climb</code> for a driving mode, or <code>!tracks info</code> to check it counts as a tank. Want a half-track? Turn Steering back on for the front two wheels.</p>`,
    `<p><i>Only works as a tank on a server running GwTracks. In other worlds the wheels can't steer, so it won't turn.</i></p>`,
  ].join("\n"));
  f.append("visible", "1");
  for (const t of bp.tags || []) f.append("tags[]", t);
  const mod = await call(`${BASE}/games/264/mods`, token, f);
  const zip = new JSZip();
  zip.file("bp.sbc", xml);
  const g = new FormData();
  g.append("filedata", new Blob([await zip.generateAsync({ type: "uint8array" })]), "blueprint.zip");
  g.append("version", "1.0");
  g.append("active", "true");
  await call(`${BASE}/games/264/mods/${mod.id}/files`, token, g);
  return { id: mod.id, url: mod.profile_url };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const bp = await fetchBlueprint(process.env.LINK);
  const { doc, grids } = analyze(bp.xml);
  const report = { title: bp.title, author: bp.author, url: bp.url, tags: bp.tags, logo: bp.logoOriginal, grids };
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1).slice(0, 4000));
  if (process.env.STEP !== "publish") return;
  const wheels = grids.reduce((n, g) => n + g.wheels.length, 0);
  const changed = convert(doc);
  const xml = new XMLSerializer().serializeToString(doc);
  const check = analyze(xml).grids.flatMap((g) => g.wheels).filter((w) => w.fields.Steering !== "false").length;
  if (check) throw new Error(`${check} wheels still steer after converting`);
  const res = await publishCopy(xml, bp, changed, wheels);
  fs.writeFileSync(path.join(OUT, "published.json"), JSON.stringify({ ...res, changed, wheels, time: new Date().toISOString() }, null, 1));
  console.log("Published", res.url);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });
