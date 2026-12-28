// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Light ↔ heavy armor: full conversion, and fitting a target mass.
import { footprint } from "../orient.mjs";

/** Light→heavy pairs found by the game's naming patterns (both blocks must exist, same size). */
export function armorPairs(data, extra = {}) {
  const toHeavy = {}, toLight = {};
  const add = (l, h) => {
    if (!data.has(l) || !data.has(h) || l === h) return;
    if (data.size(l).join() !== data.size(h).join()) return;
    toHeavy[l] = h;
    toLight[h] = l;
  };
  for (const id of Object.keys(data.blocks)) {
    const [type, sub] = id.split("/");
    if (!/Armor/.test(sub) || /Heavy/.test(sub)) continue;
    const tries = [
      sub.replace(/^(Large|Small)Block(Armor)/, "$1HeavyBlock$2"),
      sub.replace(/^(Large|Small)(?=\w*Armor)/, "$1Heavy"),
      sub.replace(/Light(?=$|[A-Z])/, "Heavy"),
    ];
    for (const t of tries) if (t !== sub && data.has(`${type}/${t}`)) { add(id, `${type}/${t}`); break; }
  }
  // the game's BlockPairName: LightX ↔ HeavyX on the same grid size (word order can differ)
  const words = (s) => s.replace(/^(Light|Heavy)/, "").split(/(?=[A-Z0-9])/).sort().join(" ");
  const heavyByPair = new Map();
  for (const [id, b] of Object.entries(data.blocks)) if (/^Heavy/.test(b.pair || "")) heavyByPair.set(`${b.cube}|${words(b.pair)}`, id);
  for (const [id, b] of Object.entries(data.blocks)) {
    if (toHeavy[id] || !/^Light/.test(b.pair || "")) continue;
    const h = heavyByPair.get(`${b.cube}|${words(b.pair)}`);
    if (h) add(id, h);
  }
  for (const [l, h] of Object.entries(extra)) add(l, h);
  return { toHeavy, toLight };
}

/** Swaps every pairable block on the grid. dir: "toHeavy" | "toLight". */
export function convertArmor(grid, dir, pairs) {
  let changed = 0;
  for (const b of grid.blocks) {
    const to = pairs[dir][b.id];
    if (to) { grid.rename(b, to); changed++; }
  }
  return { changed };
}

const sumMass = (grids, data) => grids.reduce((s, g) => s + g.blocks.reduce((t, b) => t + data.mass(b.id), 0), 0);

export function massRange(grids, data, pairs) {
  const current = sumMass(grids, data);
  let min = current, max = current;
  for (const g of grids) for (const b of g.blocks) {
    if (pairs.toLight[b.id]) min -= data.mass(b.id) - data.mass(pairs.toLight[b.id]);
    if (pairs.toHeavy[b.id]) max += data.mass(pairs.toHeavy[b.id]) - data.mass(b.id);
  }
  return { min, current, max };
}

/** How many of a block's six sides face empty space (outer hull blocks score highest). */
function exposure(grid, data) {
  const cells = new Map();
  for (const b of grid.blocks) {
    const f = footprint(data.size(b.id) || [1, 1, 1], b.orient);
    for (let x = 0; x < f[0]; x++) for (let y = 0; y < f[1]; y++) for (let z = 0; z < f[2]; z++)
      cells.set([b.min[0] + x, b.min[1] + y, b.min[2] + z].join(), b);
  }
  const score = new Map();
  for (const [key, b] of cells) {
    const [x, y, z] = key.split(",").map(Number);
    let open = 0;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
      if (!cells.has([x + dx, y + dy, z + dz].join())) open++;
    score.set(b, (score.get(b) || 0) + open);
  }
  return score;
}

/** Converts armor, outermost first, to get as close to targetKg as possible without passing it. */
export function fitMass(grids, targetKg, data, pairs) {
  const range = massRange(grids, data, pairs);
  let warning;
  let target = targetKg;
  if (target < range.min) { target = range.min; warning = `That's below the lightest this build can be (${Math.round(range.min)} kg, all light armor).`; }
  if (target > range.max) { target = range.max; warning = `That's above the heaviest this build can be (${Math.round(range.max)} kg, all heavy armor).`; }
  const dir = target >= range.current ? "toHeavy" : "toLight";
  const cands = [];
  for (const g of grids) {
    const score = exposure(g, data);
    for (const b of g.blocks) if (pairs[dir][b.id]) cands.push({ g, b, s: score.get(b) || 0, d: data.mass(pairs[dir][b.id]) - data.mass(b.id) });
  }
  cands.sort((a, b) => b.s - a.s);
  let mass = range.current, changed = 0;
  for (const c of cands) {
    const next = mass + c.d;
    if (dir === "toHeavy" ? next > target : next < target) continue;
    c.g.rename(c.b, pairs[dir][c.b.id]);
    mass = next;
    changed++;
  }
  return { changed, achievedKg: mass, ...(warning ? { warning } : {}) };
}
