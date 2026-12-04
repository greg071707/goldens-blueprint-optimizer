import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readDefinitions } from "../tools/build-blockdata.mjs";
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
