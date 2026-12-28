// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { concreteMap, convertConcrete, concretePanelRule, CONCRETE_VARIANTS } from "../optimizer/passes/concrete.mjs";

const one = { size: [1, 1, 1], comps: {}, mounts: [], cube: "Large" };
const ids = [
  "LargeBlockArmorBlock", "LargeHeavyBlockArmorBlock", "LargeBlockArmorSlope", "LargeHeavyHalfSlopeArmorBlock", "LargeBlockArmorRoundSlope",
  "GW_LG_Concrete_Block", "GW_LG_Concrete_Slope", "GW_LG_Concrete_Half_Block_Slope",
  "GW_LG_ReinforcedConcrete_Block", "GW_LG_Condensed_ReinforcedConcrete_Block",
  "GW_BR_Light_RampID_1x3", "GW_BR_Heavy_RampID_1x3", "GW_BR_HeavyArmor_RampID_1x3", "GW_BR_Concrete_RampID_1x3",
];
const blocks = Object.fromEntries(ids.map((s) => [`CubeBlock/${s}`, { ...one, size: /1x3/.test(s) ? [1, 1, 3] : [1, 1, 1] }]));
const data = new BlockData({ blocks, compMass: {} });

test("there are three concrete variants", () => {
  assert.deepEqual(Object.keys(CONCRETE_VARIANTS), ["concrete", "reinforced", "condensed"]);
});

test("light and heavy armor map to the same concrete shape", () => {
  const m = concreteMap(data, "concrete");
  assert.equal(m["CubeBlock/LargeBlockArmorBlock"], "CubeBlock/GW_LG_Concrete_Block");
  assert.equal(m["CubeBlock/LargeHeavyBlockArmorBlock"], "CubeBlock/GW_LG_Concrete_Block");
  assert.equal(m["CubeBlock/LargeBlockArmorSlope"], "CubeBlock/GW_LG_Concrete_Slope");
  assert.equal(m["CubeBlock/LargeHeavyHalfSlopeArmorBlock"], "CubeBlock/GW_LG_Concrete_Half_Block_Slope");
});

test("shapes concrete doesn't have are left out", () => {
  assert.equal(concreteMap(data, "concrete")["CubeBlock/LargeBlockArmorRoundSlope"], undefined);
});

test("the mod's ramp blocks map from light and heavy to the chosen concrete", () => {
  const m = concreteMap(data, "concrete");
  for (const f of ["Light", "Heavy", "HeavyArmor"]) assert.equal(m[`CubeBlock/GW_BR_${f}_RampID_1x3`], "CubeBlock/GW_BR_Concrete_RampID_1x3");
});

test("each variant points at its own blocks", () => {
  assert.equal(concreteMap(data, "reinforced")["CubeBlock/LargeBlockArmorBlock"], "CubeBlock/GW_LG_ReinforcedConcrete_Block");
  assert.equal(concreteMap(data, "condensed")["CubeBlock/LargeBlockArmorBlock"], "CubeBlock/GW_LG_Condensed_ReinforcedConcrete_Block");
});

function grid(size, subs) {
  const g = { size, blocks: subs.map((s, i) => ({ type: "CubeBlock", subtype: s, id: `CubeBlock/${s}`, min: [i, 0, 0], orient: { fwd: "Forward", up: "Up" }, color: "", skin: "" })) };
  g.rename = (b, id) => { b.id = id; b.subtype = id.split("/")[1]; };
  return g;
}

test("convertConcrete changes large grids only", () => {
  const big = grid("Large", ["LargeBlockArmorBlock", "LargeBlockArmorRoundSlope"]);
  const small = grid("Small", ["LargeBlockArmorBlock"]);
  assert.deepEqual(convertConcrete(big, data, "concrete"), { changed: 1 });
  assert.deepEqual(convertConcrete(small, data, "concrete"), { changed: 0 });
  assert.deepEqual(big.blocks.map((b) => b.subtype), ["GW_LG_Concrete_Block", "LargeBlockArmorRoundSlope"]);
});

test("concretePanelRule turns flat sheets of the chosen concrete into its Thick 5x5 then 3x3 panels", () => {
  assert.deepEqual(concretePanelRule("reinforced"), {
    from: ["CubeBlock/GW_LG_ReinforcedConcrete_Block"],
    to: ["CubeBlock/GW_BR_Reinforced_PanelThickID_1x5", "CubeBlock/GW_BR_Reinforced_PanelThickID_1x3"],
  });
  assert.deepEqual(concretePanelRule("condensed").to, ["CubeBlock/GW_BR_Condensed_PanelThickID_1x5", "CubeBlock/GW_BR_Condensed_PanelThickID_1x3"]);
  assert.equal(concretePanelRule("lava"), null);
});
