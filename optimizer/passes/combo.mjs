// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Golden's 1x2 combo block: two adjacent blocks (parts[0] then parts[1] along the combo block's
// long axis, same orientation, color and skin) → one combo block. Rules: [{to, parts:[a, b]}].
import { axes } from "../orient.mjs";

export function mergeCombo(grid, data, rules) {
  let replaced = 0, added = 0;
  for (const r of rules || []) {
    if (!data.has(r.to)) continue;
    const size = data.size(r.to);
    const long = ["x", "y", "z"][size.indexOf(Math.max(...size))];
    const at = new Map(grid.blocks.map((b) => [b.min.join(), b]));
    for (const a of [...grid.blocks]) {
      if (a.id !== r.parts[0] || !at.has(a.min.join())) continue;
      const step = axes(a.orient)[long];
      const cell = a.min.map((c, i) => c + step[i]);
      const b = at.get(cell.join());
      if (!b || b.id !== r.parts[1] || b.orient.fwd !== a.orient.fwd || b.orient.up !== a.orient.up || b.color !== a.color || b.skin !== a.skin) continue;
      at.delete(a.min.join());
      at.delete(cell.join());
      grid.remove(a);
      grid.remove(b);
      const [type, subtype] = r.to.split("/");
      grid.add({ type, subtype, min: a.min.map((c, i) => Math.min(c, cell[i])), orient: { ...a.orient }, color: a.color, skin: a.skin });
      replaced += 2;
      added++;
    }
  }
  return { replaced, added };
}
