// 3 single straight conveyors in a row → one 3-long conveyor of the same kind.
import { axes, axisOf, footprint, allOrientations } from "../orient.mjs";

const isStraight = (d) => d && d.size.join() === "1,1,1" && d.mounts.length === 2 && d.mounts.includes("Front") && d.mounts.includes("Back");

/** Merges runs on one grid. grid: {blocks, add(b), remove(b)}. Returns {replaced, added}. */
export function mergeConveyors(grid, data, rules) {
  const groups = new Map();
  for (const b of grid.blocks) {
    const to = rules.conveyor3x?.[b.id];
    if (!to || !data.has(to) || !isStraight(data.blocks[b.id])) continue;
    const ax = axisOf(axes(b.orient).z);
    const line = b.min.filter((_, i) => i !== ax).join();
    const key = [b.id, ax, line, b.color, b.skin].join("|");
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
        const size = data.size(to);
        const fits = (o) => footprint(size, o)[ax] === 3;
        const orient = fits(first.orient) ? first.orient : allOrientations().find((o) => o.up === first.orient.up && fits(o)) || allOrientations().find(fits);
        for (const b of three) grid.remove(b);
        const [type, subtype] = to.split("/");
        grid.add({ type, subtype, min: [...first.min], orient: { ...orient }, color: first.color, skin: first.skin });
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
