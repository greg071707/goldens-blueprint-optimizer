// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { armorPairs, convertArmor, massRange, fitMass } from "../optimizer/passes/armor.mjs";

const B = (comps, size = [1, 1, 1]) => ({ size, comps, mounts: [] });
const data = new BlockData({
  blocks: {
    "CubeBlock/LargeBlockArmorBlock": B({ SteelPlate: 25 }),
    "CubeBlock/LargeHeavyBlockArmorBlock": B({ SteelPlate: 150 }),
    "CubeBlock/LargeBlockArmorSlope": B({ SteelPlate: 13 }),
    "CubeBlock/LargeHeavyBlockArmorSlope": B({ SteelPlate: 75 }),
    "CubeBlock/LargeHalfArmorBlock": B({ SteelPlate: 12 }),
    "CubeBlock/LargeHeavyHalfArmorBlock": B({ SteelPlate: 75 }),
    "CubeBlock/LargeArmorPanelLight": B({ SteelPlate: 5 }),
    "CubeBlock/LargeArmorPanelHeavy": B({ SteelPlate: 15 }),
    "CubeBlock/LargeBlockArmorCorner": B({ SteelPlate: 4 }),
    "Thrust/LargeBlockLargeThrust": B({ SteelPlate: 1 }),
  },
  compMass: { SteelPlate: 20 },
});

test("armorPairs finds light→heavy pairs by the game's naming patterns, only when both exist", () => {
  const p = armorPairs(data);
  assert.equal(p.toHeavy["CubeBlock/LargeBlockArmorBlock"], "CubeBlock/LargeHeavyBlockArmorBlock");
  assert.equal(p.toHeavy["CubeBlock/LargeBlockArmorSlope"], "CubeBlock/LargeHeavyBlockArmorSlope");
  assert.equal(p.toHeavy["CubeBlock/LargeHalfArmorBlock"], "CubeBlock/LargeHeavyHalfArmorBlock");
  assert.equal(p.toHeavy["CubeBlock/LargeArmorPanelLight"], "CubeBlock/LargeArmorPanelHeavy");
  assert.equal(p.toHeavy["CubeBlock/LargeBlockArmorCorner"], undefined);
  assert.equal(p.toLight["CubeBlock/LargeHeavyBlockArmorBlock"], "CubeBlock/LargeBlockArmorBlock");
});

test("armorPairs adds extra pairs (Golden's brass) when given", () => {
  const d = new BlockData({ blocks: { ...data.blocks, "CubeBlock/BrassLight": B({}), "CubeBlock/BrassHeavy": B({}) }, compMass: {} });
  const p = armorPairs(d, { "CubeBlock/BrassLight": "CubeBlock/BrassHeavy" });
  assert.equal(p.toHeavy["CubeBlock/BrassLight"], "CubeBlock/BrassHeavy");
});

function grid(list) {
  const g = { size: "Large", blocks: list.map(([sub, min]) => ({ type: "CubeBlock", subtype: sub, id: `CubeBlock/${sub}`, min, orient: { fwd: "Forward", up: "Up" }, color: "", skin: "" })) };
  g.rename = (b, id) => { b.id = id; b.subtype = id.split("/")[1]; };
  return g;
}

test("convertArmor swaps every pairable block and leaves the rest", () => {
  const g = grid([["LargeBlockArmorBlock", [0, 0, 0]], ["LargeBlockArmorCorner", [1, 0, 0]], ["LargeBlockArmorSlope", [2, 0, 0]]]);
  const r = convertArmor(g, "toHeavy", armorPairs(data));
  assert.deepEqual(g.blocks.map((b) => b.subtype), ["LargeHeavyBlockArmorBlock", "LargeBlockArmorCorner", "LargeHeavyBlockArmorSlope"]);
  assert.deepEqual(r, { changed: 2 });
});

test("massRange gives current, all-light and all-heavy mass", () => {
  const g = grid([["LargeBlockArmorBlock", [0, 0, 0]], ["LargeHeavyBlockArmorBlock", [1, 0, 0]]]);
  assert.deepEqual(massRange([g], data, armorPairs(data)), { min: 1000, current: 3500, max: 6000 });
});

test("fitMass converts outermost blocks first and never passes the target", () => {
  // a 3x3x3 cube of light armor: the centre block is fully enclosed
  const list = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) list.push(["LargeBlockArmorBlock", [x, y, z]]);
  const g = grid(list);
  const pairs = armorPairs(data);
  const r = fitMass([g], 27 * 500 + 26 * 2500, data, pairs); // room for 26 upgrades, not 27
  assert.equal(r.changed, 26);
  assert.equal(g.blocks.find((b) => b.min.join() === "1,1,1").subtype, "LargeBlockArmorBlock");
  assert.equal(r.achievedKg, 27 * 500 + 26 * 2500);
  assert.equal(r.warning, undefined);
});

test("fitMass clamps a target below the all-light minimum and warns", () => {
  const g = grid([["LargeHeavyBlockArmorBlock", [0, 0, 0]]]);
  const r = fitMass([g], 1, data, armorPairs(data));
  assert.equal(g.blocks[0].subtype, "LargeBlockArmorBlock");
  assert.equal(r.achievedKg, 500);
  assert.match(r.warning, /lightest/i);
});

test("armorPairs uses the game's block pair names (LightX ↔ HeavyX, same grid size) when names differ", () => {
  const d = new BlockData({
    blocks: {
      "CubeBlock/LargeRoundArmor_Slope": { size: [1, 1, 1], comps: {}, mounts: [], pair: "LightRoundArmorSlope", cube: "Large" },
      "CubeBlock/LargeHeavyBlockArmorRoundSlope": { size: [1, 1, 1], comps: {}, mounts: [], pair: "HeavyArmorRoundSlope", cube: "Large" },
      "CubeBlock/SmallHeavyBlockArmorRoundSlope": { size: [1, 1, 1], comps: {}, mounts: [], pair: "HeavyArmorRoundSlope", cube: "Small" },
      "CubeBlock/LargeBlockArmorCornerSquare": { size: [1, 1, 1], comps: {}, mounts: [], pair: "LightArmorCornerSquare", cube: "Large" },
      "CubeBlock/LargeBlockHeavyArmorCornerSquare": { size: [1, 1, 1], comps: {}, mounts: [], pair: "HeavyArmorCornerSquare", cube: "Large" },
    },
    compMass: {},
  });
  const p = armorPairs(d);
  assert.equal(p.toHeavy["CubeBlock/LargeRoundArmor_Slope"], "CubeBlock/LargeHeavyBlockArmorRoundSlope");
  assert.equal(p.toHeavy["CubeBlock/LargeBlockArmorCornerSquare"], "CubeBlock/LargeBlockHeavyArmorCornerSquare");
});
