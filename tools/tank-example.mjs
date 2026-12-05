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
    if (!s) { s = doc.createElement("Steering"); b.appendChild(s); }
    if (s.textContent.trim() !== "false") { s.textContent = "false"; changed++; }
  }
  return changed;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const bp = await fetchBlueprint(process.env.LINK);
  const { doc, grids } = analyze(bp.xml);
  const report = { title: bp.title, author: bp.author, url: bp.url, tags: bp.tags, logo: bp.logoOriginal, grids };
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1).slice(0, 4000));
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });
