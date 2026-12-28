// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Flat sheets of light armor cubes (one block thick) → platforms / floor slabs. Rules list the
// replacement blocks biggest first (large grid: 5x5 platform, 3x3 floor slab; small grid: 3x3 slab).
// Footprints come from the game data. For each flat area every "start from size N" strategy is
// tried and the one leaving the fewest blocks wins.
import { footprint, allOrientations, DIRS } from "../orient.mjs";

const key = (c) => c.join();

/** An orientation that lays the block flat across `thin` (0=x,1=y,2=z), or null. */
function flatOrientation(size, thin) {
  const ok = allOrientations().filter((o) => { const f = footprint(size, o); return f[thin] === 1 && f.filter((v) => v > 1).length === 2; });
  return ok.find((o) => DIRS[o.up][thin] > 0) || ok[0] || null;
}

/** The fp[u]×fp[v] cells starting at `min`, or null if any is missing or taken. */
function collect(min, fp, u, v, cells, taken) {
  const take = [];
  for (let du = 0; du < fp[u]; du++)
    for (let dv = 0; dv < fp[v]; dv++) {
      const c = [...min];
      c[u] += du;
      c[v] += dv;
      const k = key(c);
      if (!cells.has(k) || taken.has(k)) return null;
      take.push(cells.get(k));
    }
  return take;
}

/** Greedy tiling of one flat area with the given block kinds, biggest first. */
function tile(cells, kinds, u, v) {
  const taken = new Set(), placed = [];
  const sorted = [...cells.values()].sort((a, b) => a.min[u] - b.min[u] || a.min[v] - b.min[v]);
  for (const k of kinds)
    for (const start of sorted) {
      if (taken.has(key(start.min))) continue;
      const take = collect(start.min, k.fp, u, v, cells, taken);
      if (!take) continue;
      for (const b of take) taken.add(key(b.min));
      placed.push({ kind: k, start, take });
    }
  return { placed, left: cells.size - taken.size };
}

export function placePlatforms(grid, data, rules) {
  const rule = rules.platforms?.[grid.size];
  const targets = (Array.isArray(rule?.to) ? rule.to : rule?.to ? [rule.to] : []).filter((id) => data.has(id));
  if (!targets.length) return { replaced: 0, added: 0 };
  const from = new Set(rule.from);

  const armorAt = new Map();
  for (const b of grid.blocks) if (from.has(b.id)) armorAt.set(key(b.min), b);
  const used = new Set();
  let replaced = 0, added = 0;

  for (const thin of [1, 0, 2]) {
    const kinds = targets
      .map((id) => { const o = flatOrientation(data.size(id), thin); return o && { id, orient: o, fp: footprint(data.size(id), o) }; })
      .filter(Boolean)
      .sort((a, b) => b.fp[0] * b.fp[1] * b.fp[2] - a.fp[0] * a.fp[1] * a.fp[2]);
    if (!kinds.length) continue;
    const [u, v] = [0, 1, 2].filter((i) => i !== thin);

    // single-thickness cells only: nothing of the same armor directly in front or behind
    const groups = new Map();
    for (const [k, b] of armorAt) {
      if (used.has(k)) continue;
      const fwd = [...b.min], back = [...b.min];
      fwd[thin]++;
      back[thin]--;
      if (armorAt.has(key(fwd)) || armorAt.has(key(back))) continue;
      const g = [b.min[thin], b.color, b.skin].join("|");
      if (!groups.has(g)) groups.set(g, new Map());
      groups.get(g).set(k, b);
    }

    for (const cells of groups.values()) {
      let best = null;
      for (let i = 0; i < kinds.length; i++) {
        const t = tile(cells, kinds.slice(i), u, v);
        if (!best || t.placed.length + t.left < best.placed.length + best.left) best = t;
      }
      for (const { kind, start, take } of best.placed) {
        for (const b of take) { used.add(key(b.min)); grid.remove(b); }
        const [type, subtype] = kind.id.split("/");
        grid.add({ type, subtype, min: [...start.min], orient: { ...kind.orient }, color: start.color, skin: start.skin });
        replaced += take.length;
        added++;
      }
    }
  }
  return { replaced, added };
}
