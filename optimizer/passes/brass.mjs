// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Golden's mode: BRASS shapes from Golden's Building Blocks Mod (mod.io 6572679), large and small grids.
//   1) flat one-thick sheets of plain cubes → that family's Thick panels (8x8 down to 2x2)
//   2) straight runs of the cubes left over → that family's Block Extenders (1x8 down to 1x2)
// Families: light armor → GW_BR_Light_, heavy armor → GW_BR_Heavy_, each concrete tier → its own
// BRASS line (large grid only, the mod has no small-grid concrete). Small-grid BRASS IDs end in _S.
// Aluminum armor (GW_AL_) → GW_AL_GW_BR_Light_, large and small grids.
// Only plain cubes of one color and skin merge; every other block is left alone.
import { placePlatforms } from "./platforms.mjs";
import { footprint, allOrientations } from "../orient.mjs";

// Aluminum armor's BRASS line comes from GW Modded Blocks & Ores (mod.io 6582790).
export const ALUMINUM = "GW_AL_GW_BR_Light_";

export const BRASS_FAMILIES = {
  Large: {
    "CubeBlock/LargeBlockArmorBlock": "GW_BR_Light_",
    "CubeBlock/LargeHeavyBlockArmorBlock": "GW_BR_Heavy_",
    "CubeBlock/GW_LG_Concrete_Block": "GW_BR_Concrete_",
    "CubeBlock/GW_LG_ReinforcedConcrete_Block": "GW_BR_Reinforced_",
    "CubeBlock/GW_LG_Condensed_ReinforcedConcrete_Block": "GW_BR_Condensed_",
    "CubeBlock/GW_AL_LargeBlockArmorBlock": ALUMINUM,
  },
  Small: {
    "CubeBlock/SmallBlockArmorBlock": "GW_BR_Light_",
    "CubeBlock/SmallHeavyBlockArmorBlock": "GW_BR_Heavy_",
    "CubeBlock/GW_AL_SmallBlockArmorBlock": ALUMINUM,
  },
};
const SIZES = [8, 7, 6, 5, 4, 3, 2];
const id = (prefix, shape, n, gridSize) => `CubeBlock/${prefix}${shape}ID_1x${n}${gridSize === "Small" ? "_S" : ""}`;

/** BRASS light ↔ heavy pairs (every shape, both grid sizes) for the armor pass. */
export function brassArmorPairs(data) {
  const out = {};
  for (const k of Object.keys(data.blocks)) {
    const sub = k.split("/")[1] || "";
    if (!sub.startsWith("GW_BR_Light_")) continue;
    const h = `CubeBlock/GW_BR_Heavy_${sub.slice("GW_BR_Light_".length)}`;
    if (data.has(h)) out[k] = h;
  }
  return out;
}

/** Thick panels for one family, biggest first, as a platform rule. */
function panelRule(from, prefix, gridSize, data) {
  const to = SIZES.map((n) => id(prefix, "PanelThick", n, gridSize)).filter((t) => data.has(t));
  return to.length ? { from: [from], to } : null;
}

/** Orientation that lays a 1x1xN block along grid axis `ax`, upright where possible. */
function lineOrientation(size, ax) {
  const ok = allOrientations().filter((o) => footprint(size, o)[ax] === Math.max(...size));
  return ok.find((o) => o.up === "Up") || ok.find((o) => o.up === "Forward") || ok[0];
}

/** How a sorted run of n cubes splits into extenders (biggest first; a single leftover stays a cube). */
export function splitRun(n, lengths) {
  const out = [];
  let left = n;
  while (left >= 2) {
    const L = lengths.find((l) => l <= left);
    if (!L) break;
    out.push(L);
    left -= L;
  }
  return out;
}

/** Extender plan for one family's cells, taking the axes in `order`. Returns [{ax, cells[]}]. */
function planRuns(cells, order, lengths) {
  const taken = new Set(), runs = [];
  for (const ax of order) {
    const lines = new Map();
    for (const [k, b] of cells) {
      if (taken.has(k)) continue;
      const line = [b.min.filter((_, i) => i !== ax).join(), b.color, b.skin].join("|");
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(b);
    }
    for (const list of lines.values()) {
      list.sort((a, b) => a.min[ax] - b.min[ax]);
      let run = [];
      const flush = () => {
        let i = 0;
        for (const L of splitRun(run.length, lengths)) {
          const part = run.slice(i, i + L);
          i += L;
          for (const b of part) taken.add(b.min.join());
          runs.push({ ax, cells: part });
        }
        run = [];
      };
      for (const b of list) {
        if (run.length && b.min[ax] !== run[run.length - 1].min[ax] + 1) flush();
        run.push(b);
      }
      flush();
    }
  }
  return { runs, left: cells.size - taken.size };
}

const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/** Merges runs of one family's cubes into Block Extenders, trying every axis order. */
function mergeExtenders(grid, data, from, prefix) {
  const lengths = SIZES.filter((n) => data.has(id(prefix, "BlockExtender", n, grid.size)));
  if (!lengths.length) return { replaced: 0, added: 0 };
  const cells = new Map();
  for (const b of grid.blocks) if (b.id === from) cells.set(b.min.join(), b);
  if (cells.size < 2) return { replaced: 0, added: 0 };
  let best = null;
  for (const order of ORDERS) {
    const p = planRuns(cells, order, lengths);
    if (!best || p.runs.length + p.left < best.runs.length + best.left) best = p;
  }
  let replaced = 0, added = 0;
  for (const { ax, cells: part } of best.runs) {
    const to = id(prefix, "BlockExtender", part.length, grid.size);
    const first = part[0];
    for (const b of part) grid.remove(b);
    const [type, subtype] = to.split("/");
    grid.add({ type, subtype, min: [...first.min], orient: { ...lineOrientation(data.size(to), ax) }, color: first.color, skin: first.skin });
    replaced += part.length;
    added++;
  }
  return { replaced, added };
}

/** Runs both steps on one grid. Returns {panels: {replaced, added}, extenders: {replaced, added}, aluminum}
 *  (aluminum = BRASS blocks placed from the aluminum line). */
export function applyBrass(grid, data) {
  const fams = BRASS_FAMILIES[grid.size] || {};
  const panels = { replaced: 0, added: 0 }, extenders = { replaced: 0, added: 0 };
  let aluminum = 0;
  for (const [from, prefix] of Object.entries(fams)) {
    if (!data.has(from)) continue;
    const rule = panelRule(from, prefix, grid.size, data);
    if (rule) {
      const r = placePlatforms(grid, data, { platforms: { [grid.size]: rule } });
      panels.replaced += r.replaced;
      panels.added += r.added;
      if (prefix === ALUMINUM) aluminum += r.added;
    }
    const e = mergeExtenders(grid, data, from, prefix);
    extenders.replaced += e.replaced;
    extenders.added += e.added;
    if (prefix === ALUMINUM) aluminum += e.added;
  }
  return { panels, extenders, aluminum };
}
