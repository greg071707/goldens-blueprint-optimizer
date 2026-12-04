// Flat sheets of light armor cubes (one block thick) → platform blocks (large grid) or floor slabs
// (small grid). The block's real footprint comes from the game data.
import { footprint, allOrientations, DIRS } from "../orient.mjs";

const key = (c) => c.join();

/** Picks an orientation that lays the block flat across `thin` (0=x,1=y,2=z). */
function flatOrientation(size, thin) {
  const ok = allOrientations().filter((o) => footprint(size, o)[thin] === 1 && footprint(size, o).filter((v) => v > 1).length === 2);
  const along = (name) => DIRS[name][thin] > 0;
  return ok.find((o) => along(o.up)) || ok[0] || null;
}

/** The fp[u]×fp[v] blocks starting at `min`, or null if any cell is missing or used. */
function collect(min, fp, u, v, cells, used) {
  const take = [];
  for (let du = 0; du < fp[u]; du++)
    for (let dv = 0; dv < fp[v]; dv++) {
      const c = [...min];
      c[u] += du;
      c[v] += dv;
      const k = key(c);
      if (!cells.has(k) || used.has(k)) return null;
      take.push(cells.get(k));
    }
  return take;
}

export function placePlatforms(grid, data, rules) {
  const rule = rules.platforms?.[grid.size];
  if (!rule || !data.has(rule.to)) return { replaced: 0, added: 0 };
  const from = new Set(rule.from);
  const size = data.size(rule.to);

  const armorAt = new Map();
  for (const b of grid.blocks) if (from.has(b.id)) armorAt.set(key(b.min), b);
  const used = new Set();
  let replaced = 0, added = 0;

  for (const thin of [1, 0, 2]) {
    const orient = flatOrientation(size, thin);
    if (!orient) continue;
    const fp = footprint(size, orient);
    const [u, v] = [0, 1, 2].filter((i) => i !== thin);
    // only single-thickness cells: nothing of the same armor directly in front or behind
    const groups = new Map();
    for (const [k, b] of armorAt) {
      if (used.has(k)) continue;
      const fwd = [...b.min], back = [...b.min];
      fwd[thin]++; back[thin]--;
      if (armorAt.has(key(fwd)) || armorAt.has(key(back))) continue;
      const g = [b.min[thin], b.color, b.skin].join("|");
      if (!groups.has(g)) groups.set(g, new Map());
      groups.get(g).set(k, b);
    }
    for (const cells of groups.values()) {
      const sorted = [...cells.values()].sort((a, b) => a.min[u] - b.min[u] || a.min[v] - b.min[v]);
      for (const start of sorted) {
        if (used.has(key(start.min))) continue;
        const take = collect(start.min, fp, u, v, cells, used);
        if (!take) continue;
        for (const b of take) { used.add(key(b.min)); grid.remove(b); }
        const [type, subtype] = rule.to.split("/");
        grid.add({ type, subtype, min: [...start.min], orient: { ...orient }, color: start.color, skin: start.skin });
        replaced += take.length;
        added++;
      }
    }
  }
  return { replaced, added };
}
