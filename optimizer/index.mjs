// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// optimize(xml, options, blockdata, rules) → {xml, stats}
// options: {mode: "vanilla"|"goldens", conveyors, platforms, combo, armor: "toHeavy"|"toLight"|undefined, targetKg,
//           concrete: "concrete"|"reinforced"|"condensed"|undefined (Golden's mode, large grids only),
//           brass: true → Golden's mode: plain cubes → BRASS Thick panels and Block Extenders (large + small grids)
//           convertOld: true → first rewrite the old AQD concrete IDs to Golden's Building Blocks Mod (6572679) (any mode)}
import { parseBlueprint, serializeBlueprint } from "./blueprint.mjs";
import { BlockData } from "./blockdata.mjs";
import { armorPairs, convertArmor, massRange, fitMass } from "./passes/armor.mjs";
import { placePlatforms } from "./passes/platforms.mjs";
import { mergeCombo } from "./passes/combo.mjs";
import { mergeConveyors } from "./passes/conveyors.mjs";
import { convertConcrete, concreteMap, concretePanelRule, CONCRETE_VARIANTS } from "./passes/concrete.mjs";
import { convertOldConcrete } from "./convertOld.mjs";
import { applyBrass, brassArmorPairs } from "./passes/brass.mjs";

function totals(grids, data) {
  let blocks = 0, pcu = 0, mass = 0;
  for (const g of grids) for (const b of g.blocks) { blocks++; pcu += data.pcu(b.id); mass += data.mass(b.id); }
  return { blocks, pcu, mass };
}
const sumUp = (a, b) => ({ replaced: a.replaced + b.replaced, added: a.added + b.added });

/** Warnings for the "convert old concrete" result (shown in the preview and kept in the stats). */
function convertWarnings(c) {
  const out = [];
  if (!c.blocks && !c.components) out.push("No old concrete blocks found in this blueprint, so there is nothing to convert.");
  if (c.unknown.length) {
    const n = c.unknown.reduce((s, u) => s + u.count, 0);
    const shown = c.unknown.slice(0, 5).map((u) => u.id).join(", ");
    out.push(`${n} old-mod blocks (${c.unknown.length} kinds: ${shown}${c.unknown.length > 5 ? ", …" : ""}) weren't recognized and were left as they are. These blocks will be missing in game.`);
  }
  return out;
}

export function optimize(xml, opts, blockdata, rules) {
  const data = blockdata instanceof BlockData ? blockdata : new BlockData(blockdata);
  const goldens = opts.mode === "goldens";
  // 0) old AQD concrete IDs → the new mod's IDs, before anything else, so the other passes see the new blocks.
  //    Text-level, so with nothing else switched on the file comes back exactly as it was apart from the IDs.
  let conv = null;
  if (opts.convertOld) {
    conv = convertOldConcrete(xml);
    xml = conv.xml;
  }
  const others = (goldens && CONCRETE_VARIANTS[opts.concrete]) || opts.targetKg > 0 || opts.armor === "toHeavy" || opts.armor === "toLight" ||
    opts.platforms || opts.conveyors || (goldens && (opts.combo || opts.brass));
  const bp = parseBlueprint(xml);
  const grids = bp.grids;
  // The result needs Golden's Building Blocks Mod (6572679), so it counts as a Golden's copy even if the other passes are vanilla.
  const stats = { mode: goldens || conv ? "goldens" : "vanilla", before: totals(grids, data), perPass: {}, warnings: [] };
  if (conv) {
    stats.perPass.convertOld = { changed: conv.blocks + conv.components, blocks: conv.blocks, components: conv.components, byFamily: conv.byFamily, unknown: conv.unknown };
    stats.warnings.push(...convertWarnings(conv));
  }
  const pairs = armorPairs(data, goldens ? { ...brassArmorPairs(data), ...(rules.goldensArmorPairs || {}) } : {});
  stats.massRange = massRange(grids, data, pairs);

  // 1) armor first, so platforms and combos see the final armor type
  if (goldens && CONCRETE_VARIANTS[opts.concrete]) {
    const map = concreteMap(data, opts.concrete);
    stats.perPass.concrete = { variant: opts.concrete, changed: grids.reduce((n, g) => n + convertConcrete(g, data, opts.concrete, map).changed, 0) };
    if (grids.some((g) => g.size !== "Large")) stats.warnings.push("Concrete is large grid only, so small grids (rotors, turrets, small ships) were left as they are.");
  } else if (typeof opts.targetKg === "number" && opts.targetKg > 0) {
    const r = fitMass(grids, opts.targetKg, data, pairs);
    stats.perPass.targetMass = { changed: r.changed, achievedKg: r.achievedKg };
    if (r.warning) stats.warnings.push(r.warning);
  } else if (opts.armor === "toHeavy" || opts.armor === "toLight") {
    stats.perPass.armor = grids.reduce((s, g) => ({ changed: s.changed + convertArmor(g, opts.armor, pairs).changed }), { changed: 0 });
  }
  // 2) BRASS shapes (Golden's mode): flat sheets → Thick panels, straight runs → Block Extenders
  if (goldens && opts.brass) {
    const r = grids.map((g) => applyBrass(g, data));
    const sum = (k) => r.reduce((s, x) => sumUp(s, x[k]), { replaced: 0, added: 0 });
    const panels = sum("panels"), extenders = sum("extenders");
    stats.perPass.brass = { replaced: panels.replaced + extenders.replaced, added: panels.added + extenders.added, panels, extenders, aluminum: r.reduce((n, x) => n + (x.aluminum || 0), 0) };
  }
  // 3) platforms / floor slabs
  //    (with concrete chosen: flat concrete → that concrete's Thick panels, large grid)
  if (opts.platforms) {
    const concrete = stats.perPass.concrete ? concretePanelRule(opts.concrete) : null;
    const prules = concrete ? { ...rules, platforms: { ...rules.platforms, Large: concrete } } : rules;
    stats.perPass.platforms = grids.reduce((s, g) => sumUp(s, placePlatforms(g, data, prules)), { replaced: 0, added: 0 });
    if (concrete) stats.perPass.platforms.kind = "concrete";
  }
  // 4) Golden's 1x2 combo block
  if (goldens && opts.combo) stats.perPass.combo = grids.reduce((s, g) => sumUp(s, mergeCombo(g, data, rules.combo1x2)), { replaced: 0, added: 0 });
  // 5) 3-long conveyors
  if (opts.conveyors) stats.perPass.conveyors = grids.reduce((s, g) => sumUp(s, mergeConveyors(g, data, rules)), { replaced: 0, added: 0 });

  stats.after = totals(grids, data);
  // Only converting: hand back the converted text itself, not a re-serialized copy.
  return { xml: conv && !others ? xml : serializeBlueprint(bp), stats };
}
