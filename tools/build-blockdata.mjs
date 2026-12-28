// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Builds blockdata.json: every block's size, components, PCU, block pair and mount sides, plus each
// component's mass, from the game's vanilla definitions (VANILLA_DIR) and every mod in
// server/Sandbox_config.sbc (downloaded from mod.io). Mods higher in the server's mod list win.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { modioGameId, modioBase, modioDownloadMod } from "./fetch-blueprint.mjs";
import { carryOverGw } from "../optimizer/blockdata.mjs";
const require = createRequire(import.meta.url);
const GWP = require("../pricing.cjs");

const kids = (el, name) => {
  const out = [];
  for (let n = el?.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (!name || n.nodeName === name)) out.push(n);
  return out;
};
const kid = (el, name) => kids(el, name)[0];
const text = (el, name) => (kid(el, name)?.textContent || "").trim();
const stripMOB = (s) => s.replace(/^MyObjectBuilder_/, "");

/** Reads one .sbc file into out = {blocks, compMass}. Later calls override earlier ones. Returns count read. */
export function readDefinitions(xml, out) {
  let doc;
  try {
    doc = new DOMParser({ onError: () => {} }).parseFromString(xml, "text/xml");
  } catch {
    return 0;
  }
  let n = 0;
  for (const list of Array.from(doc.getElementsByTagName("CubeBlocks"))) {
    if (list.parentNode?.nodeName !== "Definitions") continue;
    for (const d of kids(list, "Definition")) {
      const idEl = kid(d, "Id");
      const type = stripMOB(text(idEl, "TypeId") || idEl?.getAttribute("Type") || "");
      const sub = text(idEl, "SubtypeId") || idEl?.getAttribute("Subtype") || "";
      if (!type) continue;
      const s = kid(d, "Size");
      const comps = {};
      for (const c of kids(kid(d, "Components"), "Component")) {
        const k = c.getAttribute("Subtype");
        comps[k] = (comps[k] || 0) + Number(c.getAttribute("Count") || 0);
      }
      out.blocks[`${type}/${sub}`] = {
        cube: text(d, "CubeSize") || "Large",
        size: s ? ["x", "y", "z"].map((k) => Number(s.getAttribute(k) || 1)) : [1, 1, 1],
        comps,
        pcu: Number(text(d, "PCU") || 1),
        pair: text(d, "BlockPairName"),
        mounts: [...new Set(kids(kid(d, "MountPoints"), "MountPoint").map((m) => m.getAttribute("Side")))],
      };
      n++;
    }
  }
  for (const list of Array.from(doc.getElementsByTagName("Components"))) {
    if (list.parentNode?.nodeName !== "Definitions") continue;
    for (const c of kids(list, "Component")) {
      const sub = text(kid(c, "Id"), "SubtypeId");
      const mass = text(c, "Mass");
      if (sub && mass) out.compMass[sub] = Number(mass);
    }
  }
  return n;
}

/** Copies blocks and component masses from `from` into `out` that `out` doesn't have yet. Returns blocks added. */
export function addNew(out, from) {
  let n = 0;
  for (const [id, b] of Object.entries(from.blocks || {})) if (!(id in out.blocks)) { out.blocks[id] = b; n++; }
  for (const [c, m] of Object.entries(from.compMass || {})) if (!(c in out.compMass)) out.compMass[c] = m;
  return n;
}

function sbcFilesIn(dir) {
  const out = [], stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (/\.sbc$/i.test(e.name)) out.push(p);
    }
  }
  return out.sort();
}

async function main() {
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const world = GWP.readWorldConfig(fs.readFileSync(path.join(ROOT, "server/Sandbox_config.sbc"), "utf8"), DOMParser);
  const out = { generated: new Date().toISOString(), vanilla: 0, mods: [], blocks: {}, compMass: {} };

  const vdir = process.env.VANILLA_DIR;
  if (!vdir || !fs.existsSync(vdir)) throw new Error("VANILLA_DIR missing: the game files didn't download");
  for (const f of sbcFilesIn(vdir)) out.vanilla += readDefinitions(fs.readFileSync(f, "utf8"), out);
  console.log(`Vanilla: ${out.vanilla} blocks`);

  const key = process.env.MODIO_API_KEY;
  const gid = await modioGameId("spaceengineers", key);
  for (const m of [...world.mods].reverse()) {
    const rec = { id: m.id, name: m.name, count: 0 };
    try {
      const r = await fetch(`${modioBase()}/games/${gid}/mods/${m.id}?api_key=${encodeURIComponent(key)}`);
      if (!r.ok) throw new Error(`mod.io ${r.status}`);
      const zip = await JSZip.loadAsync(await modioDownloadMod(gid, await r.json(), key));
      for (const f of Object.values(zip.files)) if (!f.dir && /\.sbc$/i.test(f.name)) rec.count += readDefinitions(await f.async("string"), out);
      console.log(`  ✓ ${m.name}: ${rec.count} blocks`);
    } catch (e) {
      rec.error = e.message;
      console.log(`  ✗ ${m.name}: ${e.message}`);
    }
    out.mods.unshift(rec);
  }
  // Golden's mods that aren't in the server's mod list yet (server/extra-mods.json). They only add
  // blocks the game and the server's mods don't already define, so they never change existing blocks.
  let extra = [];
  try {
    extra = JSON.parse(fs.readFileSync(path.join(ROOT, "server/extra-mods.json"), "utf8")).mods || [];
  } catch {}
  for (const m of extra) {
    if (world.mods.some((w) => String(w.id) === String(m.id))) continue;
    const rec = { id: String(m.id), name: m.name, count: 0, extra: true };
    try {
      const r = await fetch(`${modioBase()}/games/${gid}/mods/${m.id}?api_key=${encodeURIComponent(key)}`);
      if (!r.ok) throw new Error(`mod.io ${r.status}`);
      const zip = await JSZip.loadAsync(await modioDownloadMod(gid, await r.json(), key));
      const mine = { blocks: {}, compMass: {} };
      for (const f of Object.values(zip.files)) if (!f.dir && /\.sbc$/i.test(f.name)) readDefinitions(await f.async("string"), mine);
      rec.count = addNew(out, mine);
      console.log(`  ✓ ${m.name} (extra): ${rec.count} new blocks of ${Object.keys(mine.blocks).length}`);
    } catch (e) {
      rec.error = e.message;
      console.log(`  ✗ ${m.name} (extra): ${e.message}`);
    }
    out.mods.push(rec);
  }
  // Keep the new Golden's Building Blocks Mod (6572679) blocks until the server's mod list includes that mod.
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(ROOT, "blockdata.json"), "utf8"));
    const kept = carryOverGw(prev, out);
    if (kept) console.log(`  kept ${kept} GW_ blocks from the previous blockdata.json (their mod isn't in the server's list yet)`);
  } catch {}
  fs.writeFileSync(path.join(ROOT, "blockdata.json"), JSON.stringify(out));
  console.log(`Wrote ${Object.keys(out.blocks).length} blocks, ${Object.keys(out.compMass).length} components`);
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });
