// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Golden's mode, large grids only: armor → Golden's Building Blocks Mod (6572679) (3 variants), shape for shape.
// Basic shapes: vanilla light/heavy armor → GW_LG_<variant>_<shape>.
// Ramps/extenders: GW_BR_Light_/Heavy_/HeavyArmor_<shape> → GW_BR_<variant>_<shape>.
// Shapes concrete doesn't have are left alone.

export const CONCRETE_VARIANTS = {
  concrete: { label: "Concrete", lg: "GW_LG_Concrete_", br: "GW_BR_Concrete_" },
  reinforced: { label: "Reinforced Concrete", lg: "GW_LG_ReinforcedConcrete_", br: "GW_BR_Reinforced_" },
  condensed: { label: "Condensed Reinforced Concrete", lg: "GW_LG_Condensed_ReinforcedConcrete_", br: "GW_BR_Condensed_" },
};

// concrete shape ← vanilla light and heavy armor subtypes
const SHAPES = {
  Block: ["LargeBlockArmorBlock", "LargeHeavyBlockArmorBlock"],
  Slope: ["LargeBlockArmorSlope", "LargeHeavyBlockArmorSlope"],
  Corner: ["LargeBlockArmorCorner", "LargeHeavyBlockArmorCorner"],
  Corner_Inv: ["LargeBlockArmorCornerInv", "LargeHeavyBlockArmorCornerInv"],
  Half_Block: ["LargeHalfArmorBlock", "LargeHeavyHalfArmorBlock"],
  Half_Block_Slope: ["LargeHalfSlopeArmorBlock", "LargeHeavyHalfSlopeArmorBlock"],
};
const BR_FROM = ["GW_BR_Light_", "GW_BR_Heavy_", "GW_BR_HeavyArmor_"];

/** {fromId: toId} for one variant; only pairs where both blocks exist and are the same size. */
export function concreteMap(data, variant) {
  const v = CONCRETE_VARIANTS[variant];
  const map = {};
  if (!v) return map;
  const add = (from, to) => {
    if (data.has(from) && data.has(to) && data.size(from).join() === data.size(to).join()) map[from] = to;
  };
  for (const [shape, sources] of Object.entries(SHAPES)) for (const s of sources) add(`CubeBlock/${s}`, `CubeBlock/${v.lg}${shape}`);
  for (const id of Object.keys(data.blocks)) {
    const sub = id.split("/")[1] || "";
    const pre = BR_FROM.find((p) => sub.startsWith(p) && !(p === "GW_BR_Heavy_" && sub.startsWith("GW_BR_HeavyArmor_")));
    if (pre) add(id, `CubeBlock/${v.br}${sub.slice(pre.length)}`);
  }
  return map;
}

/** Converts one grid. Small grids are never touched (concrete is large grid only). */
export function convertConcrete(grid, data, variant, map = concreteMap(data, variant)) {
  if (grid.size !== "Large") return { changed: 0 };
  let changed = 0;
  for (const b of grid.blocks) {
    const to = map[b.id];
    if (to) { grid.rename(b, to); changed++; }
  }
  return { changed };
}

/** Platform rule for the chosen concrete: flat sheets of its block → its Thick panels, 5x5 then 3x3. */
export function concretePanelRule(variant) {
  const v = CONCRETE_VARIANTS[variant];
  if (!v) return null;
  return { from: [`CubeBlock/${v.lg}Block`], to: [`CubeBlock/${v.br}PanelThickID_1x5`, `CubeBlock/${v.br}PanelThickID_1x3`] };
}
