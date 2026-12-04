import { test } from "node:test";
import assert from "node:assert/strict";
import { optimize } from "../optimizer/index.mjs";
import { parseBlueprint } from "../optimizer/blueprint.mjs";

const blockdata = {
  blocks: {
    "CubeBlock/LargeBlockArmorBlock": { size: [1, 1, 1], comps: { SteelPlate: 25 }, pcu: 1, mounts: [] },
    "CubeBlock/LargeHeavyBlockArmorBlock": { size: [1, 1, 1], comps: { SteelPlate: 150 }, pcu: 1, mounts: [] },
    "CubeBlock/LargeBlockStructural_Platform": { size: [3, 1, 3], comps: { SteelPlate: 30 }, pcu: 1, mounts: [] },
    "ConveyorConnector/ConveyorTube": { size: [1, 1, 1], comps: { SmallTube: 12 }, pcu: 10, mounts: ["Front", "Back"] },
    "ConveyorConnector/ConveyorTube3X": { size: [1, 1, 3], comps: { SmallTube: 36 }, pcu: 10, mounts: ["Front", "Back"] },
    "CubeBlock/BrassLight": { size: [1, 1, 1], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] },
    "CubeBlock/BrassHeavy": { size: [1, 1, 1], comps: { SteelPlate: 2 }, pcu: 1, mounts: [] },
    "CubeBlock/A": { size: [1, 1, 1], comps: {}, pcu: 1, mounts: [] },
    "CubeBlock/B": { size: [1, 1, 1], comps: {}, pcu: 1, mounts: [] },
    "CubeBlock/Combo": { size: [1, 1, 2], comps: {}, pcu: 1, mounts: [] },
  },
  compMass: { SteelPlate: 20, SmallTube: 4 },
};
const rules = {
  conveyor3x: { "ConveyorConnector/ConveyorTube": "ConveyorConnector/ConveyorTube3X" },
  platforms: { Large: { from: ["CubeBlock/LargeBlockArmorBlock"], to: "CubeBlock/LargeBlockStructural_Platform" } },
  goldensArmorPairs: { "CubeBlock/BrassLight": "CubeBlock/BrassHeavy" },
  combo1x2: [{ to: "CubeBlock/Combo", parts: ["CubeBlock/A", "CubeBlock/B"] }],
};

const blk = (type, sub, [x, y, z], fwd = "Forward") =>
  `<MyObjectBuilder_CubeBlock xsi:type="MyObjectBuilder_${type}"><SubtypeName>${sub}</SubtypeName><Min x="${x}" y="${y}" z="${z}" /><BlockOrientation Forward="${fwd}" Up="Up" /></MyObjectBuilder_CubeBlock>`;
function bp(blocks) {
  return `<?xml version="1.0"?><Definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><ShipBlueprints><ShipBlueprint><CubeGrids><CubeGrid><GridSizeEnum>Large</GridSizeEnum><CubeBlocks>${blocks.join("")}</CubeBlocks></CubeGrid></CubeGrids></ShipBlueprint></ShipBlueprints></Definitions>`;
}
const sheet = []; for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) sheet.push(blk("CubeBlock", "LargeBlockArmorBlock", [x, 0, z]));
const tubes = [0, 1, 2].map((z) => blk("ConveyorConnector", "ConveyorTube", [10, 10, z]));
const xml = bp([...sheet, ...tubes, blk("CubeBlock", "BrassLight", [20, 0, 0]), blk("CubeBlock", "A", [30, 0, 0]), blk("CubeBlock", "B", [30, 0, 1])]);
const ids = (out) => parseBlueprint(out).grids[0].blocks.map((b) => b.subtype).sort();

test("vanilla mode runs conveyors and platforms, skips Golden's-only passes", () => {
  const r = optimize(xml, { mode: "vanilla", conveyors: true, platforms: true }, blockdata, rules);
  assert.deepEqual(ids(r.xml), ["A", "B", "BrassLight", "ConveyorTube3X", "LargeBlockStructural_Platform"]);
  assert.equal(r.stats.before.blocks, 15);
  assert.equal(r.stats.after.blocks, 5);
  assert.deepEqual(r.stats.perPass.conveyors, { replaced: 3, added: 1 });
  assert.deepEqual(r.stats.perPass.platforms, { replaced: 9, added: 1 });
});

test("Golden's mode adds the combo block and brass armor pairs", () => {
  const r = optimize(xml, { mode: "goldens", combo: true, armor: "toHeavy" }, blockdata, rules);
  assert.deepEqual(ids(r.xml), ["BrassHeavy", "Combo", "ConveyorTube", "ConveyorTube", "ConveyorTube", ...Array(9).fill("LargeHeavyBlockArmorBlock")].sort());
});

test("armor conversion runs before platforms (heavy sheets don't become platforms)", () => {
  const r = optimize(xml, { mode: "vanilla", armor: "toHeavy", platforms: true }, blockdata, rules);
  assert.equal(ids(r.xml).filter((s) => s === "LargeBlockStructural_Platform").length, 0);
});

test("a target mass reports the achievable range and the mass reached", () => {
  const r = optimize(xml, { mode: "vanilla", targetKg: 1 }, blockdata, rules);
  assert.equal(r.stats.massRange.min, r.stats.after.mass);
  assert.match(r.stats.warnings[0], /lightest/);
});

test("stats count PCU and mass", () => {
  const r = optimize(xml, { mode: "vanilla" }, blockdata, rules);
  assert.equal(r.stats.before.pcu, 9 + 30 + 1 + 2);
  assert.equal(r.stats.before.mass, 9 * 500 + 3 * 48 + 20);
});

test("Golden's mode concrete option converts large-grid armor and warns about small grids", () => {
  const bd = { ...blockdata, blocks: { ...blockdata.blocks, "CubeBlock/AQD_LG_ReinforcedConcrete_Block": { size: [1, 1, 1], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] } } };
  const smallGrid = `<CubeGrid><GridSizeEnum>Small</GridSizeEnum><CubeBlocks>${blk("CubeBlock", "LargeBlockArmorBlock", [0, 0, 0])}</CubeBlocks></CubeGrid>`;
  const two = xml.replace("</CubeGrids>", smallGrid + "</CubeGrids>");
  const r = optimize(two, { mode: "goldens", concrete: "reinforced", platforms: true }, bd, rules);
  const grids = parseBlueprint(r.xml).grids;
  assert.equal(grids[0].blocks.filter((b) => b.subtype === "AQD_LG_ReinforcedConcrete_Block").length, 9);
  assert.equal(grids[1].blocks[0].subtype, "LargeBlockArmorBlock");
  assert.equal(r.stats.perPass.concrete.changed, 9);
  assert.ok(r.stats.warnings.some((w) => /small grid/i.test(w)));
});

test("concrete is ignored in vanilla mode", () => {
  const r = optimize(xml, { mode: "vanilla", concrete: "concrete" }, blockdata, rules);
  assert.equal(r.stats.perPass.concrete, undefined);
});

test("with concrete chosen, platforms use the concrete's Thick panels (5x5 first, then 3x3)", () => {
  const sq = (n) => ({ size: [n, 1, n], comps: {}, pcu: 1, mounts: [] });
  const bd = { ...blockdata, blocks: { ...blockdata.blocks,
    "CubeBlock/AQD_LG_Concrete_Block": { size: [1, 1, 1], comps: {}, pcu: 1, mounts: [] },
    "CubeBlock/AQD_BR_Concrete_PanelThickID_1x5": sq(5),
    "CubeBlock/AQD_BR_Concrete_PanelThickID_1x3": sq(3),
  } };
  const big = []; for (let x = 0; x < 8; x++) for (let z = 0; z < 5; z++) big.push(blk("CubeBlock", "LargeBlockArmorBlock", [x, 0, z]));
  const r = optimize(bp(big), { mode: "goldens", concrete: "concrete", platforms: true }, bd, rules);
  const subs = parseBlueprint(r.xml).grids[0].blocks.map((b) => b.subtype);
  assert.equal(subs.filter((s) => s === "AQD_BR_Concrete_PanelThickID_1x5").length, 1);
  assert.equal(subs.filter((s) => s === "AQD_BR_Concrete_PanelThickID_1x3").length, 1);
  assert.equal(subs.filter((s) => s === "AQD_LG_Concrete_Block").length, 40 - 25 - 9);
  assert.equal(r.stats.perPass.platforms.kind, "concrete");
});
