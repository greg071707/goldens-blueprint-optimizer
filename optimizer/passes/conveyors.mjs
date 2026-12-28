// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// 3 single straight conveyors in a row → one 3-long conveyor of the same kind.
// The run direction is the 3-long block's long local axis (game data: large tubes are 1x3x1,
// small tubes 1x1x3). The 3-long block keeps the first tube's orientation, so its ports line up.
import { axes, axisOf } from "../orient.mjs";

const SIDES = { x: ["Left", "Right"], y: ["Bottom", "Top"], z: ["Front", "Back"] };
const longAxis = (size) => ["x", "y", "z"][size.indexOf(Math.max(...size))];

/** A single 1x1x1 piece that connects along `local`: two mounts on exactly those sides, or a full-face duct. */
function straightAlong(d, local) {
  if (!d || d.size.join() !== "1,1,1") return false;
  if (d.mounts.length === 6) return true;
  return d.mounts.length === 2 && SIDES[local].every((s) => d.mounts.includes(s));
}

/** Merges runs on one grid. grid: {blocks, add(b), remove(b)}. Returns {replaced, added}. */
export function mergeConveyors(grid, data, rules) {
  const groups = new Map();
  for (const b of grid.blocks) {
    const to = rules.conveyor3x?.[b.id];
    if (!to || !data.has(to)) continue;
    const local = longAxis(data.size(to));
    if (data.size(to).filter((v) => v === 3).length !== 1 || !straightAlong(data.blocks[b.id], local)) continue;
    const ax = axisOf(axes(b.orient)[local]);
    const line = b.min.filter((_, i) => i !== ax).join();
    const key = [b.id, b.orient.fwd, b.orient.up, ax, line, b.color, b.skin].join("|");
    if (!groups.has(key)) groups.set(key, { ax, to, list: [] });
    groups.get(key).list.push(b);
  }

  let replaced = 0, added = 0;
  for (const { ax, to, list } of groups.values()) {
    list.sort((a, b) => a.min[ax] - b.min[ax]);
    let run = [];
    const flush = () => {
      for (let i = 0; i + 3 <= run.length; i += 3) {
        const three = run.slice(i, i + 3);
        const first = three[0];
        for (const b of three) grid.remove(b);
        const [type, subtype] = to.split("/");
        grid.add({ type, subtype, min: [...first.min], orient: { ...first.orient }, color: first.color, skin: first.skin });
        replaced += 3;
        added++;
      }
      run = [];
    };
    for (const b of list) {
      if (run.length && b.min[ax] !== run[run.length - 1].min[ax] + 1) flush();
      run.push(b);
    }
    flush();
  }
  return { replaced, added };
}
