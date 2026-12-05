// Builds a GW Tank Tracks example from a mod.io tank blueprint: swaps its wheels for GW track wheels
// (idler at the front, sprocket at the back, road wheels between) and wraps each side in GW track links,
// the same way the server's !tracks wrap does. STEP=analyze writes tank-example/tracks/report.json,
// STEP=publish also publishes it from the bot account with the GW Tank Tracks mod as a dependency.
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { fetchBlueprint } from "./fetch-blueprint.mjs";

const OUT = "tank-example/tracks";
const MOD_ID = 6574187;
const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const BASE = (process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1").replace(/\/+$/, "");
const kids = (el, name) => { const o = []; for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (!name || n.nodeName === name)) o.push(n); return o; };
const kid = (el, name) => kids(el, name)[0];
const txt = (el, name) => (kid(el, name)?.textContent || "").trim();
const typeOf = (el) => (el.getAttributeNS(XSI, "type") || el.getAttribute("xsi:type") || "").replace(/^MyObjectBuilder_/, "");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---- vector helpers
const V = (x, y, z) => [x, y, z];
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, s) => a.map((v) => v * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const DIR = { Forward: V(0, 0, -1), Backward: V(0, 0, 1), Left: V(-1, 0, 0), Right: V(1, 0, 0), Up: V(0, 1, 0), Down: V(0, -1, 0) };
const dirName = (v) => Object.keys(DIR).find((k) => DIR[k].every((c, i) => c === Math.round(v[i])));
const vec = (el) => (el ? V(Number(el.getAttribute("x") || 0), Number(el.getAttribute("y") || 0), Number(el.getAttribute("z") || 0)) : V(0, 0, 0));
const orient = (b) => { const o = kid(b, "BlockOrientation"); return { f: DIR[o?.getAttribute("Forward") || "Forward"], u: DIR[o?.getAttribute("Up") || "Up"] }; };
const rotate = (o, v) => { const r = cross(o.f, o.u); return add(add(mul(r, v[0]), mul(o.u, v[1])), mul(o.f, -v[2])); };

// ---- the same plan as GwTracks' WrapPlan (src/Core/WrapPlan.cs)
const lo = (c, r) => Math.ceil(c - r - 0.5 + 0.01);
const hi = (c, r) => Math.floor(c + r + 0.5 - 0.01);
function planSide(side) {
  const f0 = Math.min(...side.map((w) => lo(w.F, w.R))), f1 = Math.max(...side.map((w) => hi(w.F, w.R)));
  const u0 = Math.min(...side.map((w) => lo(w.U, w.R))), u1 = Math.max(...side.map((w) => hi(w.U, w.R)));
  const ls = side.map((w) => w.L).sort((a, b) => a - b);
  const l = Math.round(ls[Math.floor(ls.length / 2)]);
  const out = [];
  // end links stop a quarter cell above the lowest wheel bottom so they never drag on the ground
  const ue = Math.max(u0, Math.ceil(Math.min(...side.map((w) => w.U - w.R)) + 0.75));
  for (let f = f0; f <= f1; f++) out.push({ F: f, U: u1 + 1, L: l, out1: "Up", along: "Forward" });
  for (let u = ue; u <= u1; u++) { out.push({ F: f1 + 1, U: u, L: l, out1: "Forward", along: "Up" }); out.push({ F: f0 - 1, U: u, L: l, out1: "Back", along: "Up" }); }
  out.push({ F: f1 + 1, U: u1 + 1, L: l, curve: true, out1: "Up", out2: "Forward" });
  out.push({ F: f0 - 1, U: u1 + 1, L: l, curve: true, out1: "Up", out2: "Back" });
  return out;
}
const opp = { Up: "Down", Down: "Up", Forward: "Back", Back: "Forward" };

export function build(xml) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const grids = Array.from(doc.getElementsByTagName("CubeGrid"));
  const blocksOf = (g) => kids(kid(g, "CubeBlocks") || g, "MyObjectBuilder_CubeBlock");
  const main = grids.reduce((a, g) => (blocksOf(g).length > blocksOf(a).length ? g : a));
  const gs = txt(main, "GridSizeEnum") === "Large" ? 2.5 : 0.5;
  const size = gs === 2.5 ? "Large" : "Small";
  const frame = (g) => { const p = kid(g, "PositionAndOrientation"); const pos = vec(kid(p, "Position")); const f = vec(kid(p, "Forward")); const u = vec(kid(p, "Up")); return { pos, f, u, r: cross(f, u) }; };
  const toWorld = (fr, local) => add(add(add(fr.pos, mul(fr.r, local[0])), mul(fr.u, local[1])), mul(fr.f, -local[2]));
  const mf = frame(main);
  const toMain = (w) => { const d = sub(w, mf.pos); return [dot(d, mf.r) / gs, dot(d, mf.u) / gs, -dot(d, mf.f) / gs]; };

  const seat = blocksOf(main).find((b) => typeOf(b) === "Cockpit") || blocksOf(main).find((b) => /Cockpit|Seat/.test(typeOf(b)));
  const so = orient(seat);
  const F = so.f, U = so.u, R = cross(F, U);

  // wheels (on their own subgrids) by entity id
  const wheelById = new Map();
  for (const g of grids) for (const b of blocksOf(g)) if (typeOf(b) === "Wheel") wheelById.set(txt(b, "EntityId"), { b, g });

  const susp = blocksOf(main).filter((b) => typeOf(b) === "MotorSuspension");
  const wheels = [];
  for (const s of susp) {
    const w = wheelById.get(txt(s, "TopBlockId"));
    if (!w) continue;
    const sub3 = /3x3/.test(txt(s, "SubtypeName")), sub5 = /5x5/.test(txt(s, "SubtypeName"));
    const wsize = sub5 ? [5, 2, 5] : sub3 ? [3, 2, 3] : [1, 1, 1];
    const wgs = txt(w.g, "GridSizeEnum") === "Large" ? 2.5 : 0.5;
    const o = orient(w.b);
    const min = vec(kid(w.b, "Min"));
    const rs = rotate(o, wsize).map((v) => Math.abs(Math.round(v)));
    const centre = mul(add(min, mul(sub(rs, [1, 1, 1]), 0.5)), wgs);
    const c = toMain(toWorld(frame(w.g), centre));
    wheels.push({ s, w: w.b, cell: c, F: dot(c, F), U: dot(c, U), L: dot(c, R), R: (sub5 ? 2.5 : sub3 ? 1.5 : 0.5) * wgs / gs });
  }
  if (wheels.length < 4) throw new Error(`only ${wheels.length} wheels with a wheel attached`);

  // sides, then kinds (front = idler, back = sprocket, others road wheels)
  const mid = (Math.min(...wheels.map((w) => w.L)) + Math.max(...wheels.map((w) => w.L))) / 2;
  const sides = [wheels.filter((w) => w.L < mid), wheels.filter((w) => w.L >= mid)];
  const swaps = [];
  for (const side of sides) {
    const fs_ = side.map((w) => w.F);
    const fmax = Math.max(...fs_), fmin = Math.min(...fs_);
    for (const w of side) {
      const kind = w.F === fmax ? "Idler" : w.F === fmin ? "Sprocket" : "Roadwheel";
      const old = txt(w.s, "SubtypeName");
      const left = /mirrored/i.test(old) ? "Left" : "";
      const sz = /5x5/.test(old) ? "3x3" : /3x3/.test(old) ? "3x3" : "1x1";
      const ns = `GWTrack${kind}${size}${sz}${left}`;
      const nw = `GWTrack${kind}Wheel${txt(w.w.parentNode.parentNode, "GridSizeEnum") === "Large" ? "Large" : "Small"}${sz}${left}`;
      kid(w.s, "SubtypeName").textContent = ns;
      const oldW = txt(w.w, "SubtypeName");
      kid(w.w, "SubtypeName").textContent = nw;
      let st = kid(w.s, "Steering"); if (st) st.textContent = "false";
      swaps.push({ from: old, to: ns, wheelFrom: oldW, wheelTo: nw, F: +w.F.toFixed(2), U: +w.U.toFixed(2), L: +w.L.toFixed(2) });
    }
  }

  // occupied cells on the main grid (block Min, plus wheel spans so links never go inside wheels)
  const taken = new Map(blocksOf(main).map((b) => [vec(kid(b, "Min")).join(","), b]));
  const cellOf = (p) => add(add(mul(F, p.F), mul(U, p.U)), mul(R, p.L));
  const tdir = (d) => ({ Up: U, Down: mul(U, -1), Forward: F, Back: mul(F, -1) })[d];
  const cubes = kid(main, "CubeBlocks");
  const ownerOf = txt(seat, "Owner"), builtBy = txt(seat, "BuiltBy");
  const color = kid(seat, "ColorMaskHSV");
  let placed = 0, skipped = 0, replaced = 0;
  const links = [];
  for (const side of sides) for (const p of planSide(side)) {
    const cell = cellOf(p);
    const key = cell.join(",");
    const there = taken.get(key);
    if (there === true) { skipped++; continue; }
    if (there) {
      // armour plates (e.g. fenders) in the track's path make way for the track; anything else stays
      if (typeOf(there) === "CubeBlock" && /Armor/i.test(txt(there, "SubtypeName")) && !txt(there, "EntityId")) {
        const prev = there.previousSibling;
        if (prev && prev.nodeType === 3) cubes.removeChild(prev);
        cubes.removeChild(there);
        replaced++;
      } else { skipped++; continue; }
    }
    taken.set(key, true);
    const up = tdir(opp[p.out1]);
    const fwd = p.curve ? tdir(opp[p.out2]) : tdir(p.along);
    const b = doc.createElement("MyObjectBuilder_CubeBlock");
    b.setAttribute("xsi:type", "MyObjectBuilder_CubeBlock");
    const add_ = (name, text) => { const e = doc.createElement(name); if (text !== undefined) e.textContent = text; b.appendChild(e); return e; };
    add_("SubtypeName", `GWTrackLink${p.curve ? "Curve" : "Straight"}${size}`);
    const m = add_("Min"); m.setAttribute("x", cell[0]); m.setAttribute("y", cell[1]); m.setAttribute("z", cell[2]);
    const o = add_("BlockOrientation"); o.setAttribute("Forward", dirName(fwd)); o.setAttribute("Up", dirName(up));
    if (color) b.appendChild(color.cloneNode(true));
    if (ownerOf) add_("Owner", ownerOf);
    if (builtBy) add_("BuiltBy", builtBy);
    cubes.appendChild(doc.createTextNode("\n        "));
    cubes.appendChild(b);
    placed++;
    links.push(`${p.curve ? "curve" : "straight"} ${key} ${dirName(fwd)}/${dirName(up)}`);
  }
  return { doc, report: { seat: { forward: dirName(F), up: dirName(U) }, swaps, placed, replaced, skipped, links } };
}

async function call(url, token, form) {
  const r = await fetch(url, { method: "POST", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, body: form });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`mod.io refused ${url.replace(BASE, "")}: ${r.status} ${body?.error?.message || ""} ${JSON.stringify(body?.error?.errors || {})}`);
  return body;
}

async function publish(xml, bp, rep) {
  const token = process.env.MODIO_WRITE_TOKEN;
  const logo = await fetch(bp.logoOriginal);
  const f = new FormData();
  f.append("logo", new Blob([await logo.arrayBuffer()]), "logo.png");
  f.append("name", "Golden's Wasteland Tank template (GW Tank Tracks)");
  f.append("summary", `GW Tank Tracks example: copy of "${bp.title}" by ${bp.author} with GW track wheels and track links. Needs the GW Tank Tracks mod. All credit to the creator.`.slice(0, 250));
  f.append("description", [
    `<p><b>GW Tank Tracks example.</b> A copy of <a href="${esc(bp.url)}">${esc(bp.title)}</a> by <b>${esc(bp.author)}</b>, made for the Golden's Wasteland server. All credit for the design goes to them.</p>`,
    `<p><b>What changed:</b> its ${rep.swaps.length} wheels are now GW Tank Tracks blocks (an idler at the front and a drive sprocket at the back of each side, road wheels between), and ${rep.placed} track link blocks wrap over the top and round the ends of each side (${rep.replaced} fender armour blocks in the track's path were swapped for track links). Nothing else was changed.</p>`,
    `<p><b>Needs the <a href="https://mod.io/g/spaceengineers/m/gw-tank-tracks">GW Tank Tracks</a> mod</b> in the world.</p>`,
    `<p><b>Driving:</b> on the Golden's Wasteland server it turns like a tank with left/right (left stick on Xbox, A/D on PC). Sit in it and type <code>!tracks</code> for the commands. In other worlds it only drives forward and back.</p>`,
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
  let dep = "ok";
  try { const d = new FormData(); d.append("dependencies[]", String(MOD_ID)); await call(`${BASE}/games/264/mods/${mod.id}/dependencies`, token, d); } catch (e) { dep = e.message; }
  return { id: mod.id, url: mod.profile_url, dependency: dep };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const bp = await fetchBlueprint(process.env.LINK || "https://mod.io/g/spaceengineers/m/goldens-wasteland-tank-template");
  const { doc, report } = build(bp.xml);
  const xml = new XMLSerializer().serializeToString(doc);
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
  fs.writeFileSync(path.join(OUT, "bp.sbc"), xml);
  console.log(JSON.stringify({ ...report, links: report.links.length }, null, 1));
  if (process.env.STEP !== "publish") return;
  if (fs.existsSync(path.join(OUT, "published.json"))) { console.log("already published"); return; }
  const res = await publish(xml, bp, report);
  fs.writeFileSync(path.join(OUT, "published.json"), JSON.stringify({ ...res, time: new Date().toISOString() }, null, 1));
  console.log("Published", res);
}

main().catch((e) => { console.error(e); process.exit(1); });
