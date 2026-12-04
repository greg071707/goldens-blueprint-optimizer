// optimize(xml, options, blockdata, rules) → {xml, stats}
// options: {mode: "vanilla"|"goldens", conveyors, platforms, combo, armor: "toHeavy"|"toLight"|undefined, targetKg}
import { parseBlueprint, serializeBlueprint } from "./blueprint.mjs";
import { BlockData } from "./blockdata.mjs";
import { armorPairs, convertArmor, massRange, fitMass } from "./passes/armor.mjs";
import { placePlatforms } from "./passes/platforms.mjs";
import { mergeCombo } from "./passes/combo.mjs";
import { mergeConveyors } from "./passes/conveyors.mjs";

function totals(grids, data) {
  let blocks = 0, pcu = 0, mass = 0;
  for (const g of grids) for (const b of g.blocks) { blocks++; pcu += data.pcu(b.id); mass += data.mass(b.id); }
  return { blocks, pcu, mass };
}
const sumUp = (a, b) => ({ replaced: a.replaced + b.replaced, added: a.added + b.added });

export function optimize(xml, opts, blockdata, rules) {
  const data = blockdata instanceof BlockData ? blockdata : new BlockData(blockdata);
  const goldens = opts.mode === "goldens";
  const bp = parseBlueprint(xml);
  const grids = bp.grids;
  const stats = { mode: goldens ? "goldens" : "vanilla", before: totals(grids, data), perPass: {}, warnings: [] };
  const pairs = armorPairs(data, goldens ? rules.goldensArmorPairs || {} : {});
  stats.massRange = massRange(grids, data, pairs);

  // 1) armor first, so platforms and combos see the final armor type
  if (typeof opts.targetKg === "number" && opts.targetKg > 0) {
    const r = fitMass(grids, opts.targetKg, data, pairs);
    stats.perPass.targetMass = { changed: r.changed, achievedKg: r.achievedKg };
    if (r.warning) stats.warnings.push(r.warning);
  } else if (opts.armor === "toHeavy" || opts.armor === "toLight") {
    stats.perPass.armor = grids.reduce((s, g) => ({ changed: s.changed + convertArmor(g, opts.armor, pairs).changed }), { changed: 0 });
  }
  // 2) platforms / floor slabs
  if (opts.platforms) stats.perPass.platforms = grids.reduce((s, g) => sumUp(s, placePlatforms(g, data, rules)), { replaced: 0, added: 0 });
  // 3) Golden's 1x2 combo block
  if (goldens && opts.combo) stats.perPass.combo = grids.reduce((s, g) => sumUp(s, mergeCombo(g, data, rules.combo1x2)), { replaced: 0, added: 0 });
  // 4) 3-long conveyors
  if (opts.conveyors) stats.perPass.conveyors = grids.reduce((s, g) => sumUp(s, mergeConveyors(g, data, rules)), { replaced: 0, added: 0 });

  stats.after = totals(grids, data);
  return { xml: serializeBlueprint(bp), stats };
}
