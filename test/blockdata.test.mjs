// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readDefinitions, addNew } from "../tools/build-blockdata.mjs";
import { BlockData } from "../optimizer/blockdata.mjs";

const dir = new URL("./fixtures/defs/", import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, dir), "utf8");

test("readDefinitions collects size, components, PCU, mount sides and component mass", () => {
  const out = { blocks: {}, compMass: {} };
  readDefinitions(read("CubeBlocks_Test.sbc"), out);
  readDefinitions(read("Components_Test.sbc"), out);
  assert.deepEqual(out.blocks["ConveyorConnector/ConveyorTube3X"], {
    cube: "Large", size: [1, 1, 3], comps: { InteriorPlate: 3, SmallTube: 36 }, pcu: 10, pair: "", mounts: ["Front", "Back"],
  });
  assert.equal(out.compMass.SteelPlate, 20);
});

test("a later definition (higher-priority mod) overrides an earlier one", () => {
  const out = { blocks: {}, compMass: {} };
  readDefinitions(read("CubeBlocks_Test.sbc"), out);
  readDefinitions(read("mod/Override.sbc"), out);
  assert.deepEqual(out.blocks["CubeBlock/LargeBlockArmorBlock"].comps, { SteelPlate: 10 });
});

test("BlockData gives size and mass (sum of component masses)", () => {
  const out = { blocks: {}, compMass: {} };
  for (const f of ["CubeBlocks_Test.sbc", "Components_Test.sbc"]) readDefinitions(read(f), out);
  const d = new BlockData(out);
  assert.deepEqual(d.size("ConveyorConnector/ConveyorTube3X"), [1, 1, 3]);
  assert.equal(d.mass("ConveyorConnector/ConveyorTube3X"), 3 * 3 + 36 * 4);
  assert.equal(d.mass("CubeBlock/LargeBlockArmorBlock"), 500);
  assert.equal(d.size("CubeBlock/Nope"), null);
  assert.equal(d.mass("CubeBlock/Nope"), 0);
});

import { carryOverGw } from "../optimizer/blockdata.mjs";

test("carryOverGw keeps GW_ blocks the new build is missing, and never overrides what it has", () => {
  const prev = {
    blocks: { "CubeBlock/GW_LG_Concrete_Block": { size: [1, 1, 1] }, "CubeBlock/GW_BR_X": { size: [9, 9, 9] }, "CubeBlock/Other": { size: [2, 2, 2] } },
    compMass: { GW_Concrete: 100, SteelPlate: 20 },
  };
  const next = { blocks: { "CubeBlock/GW_BR_X": { size: [1, 1, 1] } }, compMass: {} };
  assert.equal(carryOverGw(prev, next), 1);
  assert.deepEqual(Object.keys(next.blocks).sort(), ["CubeBlock/GW_BR_X", "CubeBlock/GW_LG_Concrete_Block"]);
  assert.deepEqual(next.blocks["CubeBlock/GW_BR_X"].size, [1, 1, 1]);
  assert.deepEqual(next.compMass, { GW_Concrete: 100 });
});

test("carryOverGw copes with no earlier file", () => {
  const next = { blocks: {}, compMass: {} };
  assert.equal(carryOverGw(undefined, next), 0);
});

test("addNew only adds blocks and components that aren't defined yet", () => {
  const out = { blocks: { "CubeBlock/A": { pcu: 1 } }, compMass: { SteelPlate: 20 } };
  const n = addNew(out, { blocks: { "CubeBlock/A": { pcu: 99 }, "CubeBlock/B": { pcu: 2 } }, compMass: { SteelPlate: 1, GW_Alu: 5 } });
  assert.equal(n, 1);
  assert.equal(out.blocks["CubeBlock/A"].pcu, 1);
  assert.equal(out.blocks["CubeBlock/B"].pcu, 2);
  assert.equal(out.compMass.SteelPlate, 20);
  assert.equal(out.compMass.GW_Alu, 5);
});
