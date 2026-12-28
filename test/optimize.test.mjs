// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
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
  const bd = { ...blockdata, blocks: { ...blockdata.blocks, "CubeBlock/GW_LG_ReinforcedConcrete_Block": { size: [1, 1, 1], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] } } };
  const smallGrid = `<CubeGrid><GridSizeEnum>Small</GridSizeEnum><CubeBlocks>${blk("CubeBlock", "LargeBlockArmorBlock", [0, 0, 0])}</CubeBlocks></CubeGrid>`;
  const two = xml.replace("</CubeGrids>", smallGrid + "</CubeGrids>");
  const r = optimize(two, { mode: "goldens", concrete: "reinforced", platforms: true }, bd, rules);
  const grids = parseBlueprint(r.xml).grids;
  assert.equal(grids[0].blocks.filter((b) => b.subtype === "GW_LG_ReinforcedConcrete_Block").length, 9);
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
    "CubeBlock/GW_LG_Concrete_Block": { size: [1, 1, 1], comps: {}, pcu: 1, mounts: [] },
    "CubeBlock/GW_BR_Concrete_PanelThickID_1x5": sq(5),
    "CubeBlock/GW_BR_Concrete_PanelThickID_1x3": sq(3),
  } };
  const big = []; for (let x = 0; x < 8; x++) for (let z = 0; z < 5; z++) big.push(blk("CubeBlock", "LargeBlockArmorBlock", [x, 0, z]));
  const r = optimize(bp(big), { mode: "goldens", concrete: "concrete", platforms: true }, bd, rules);
  const subs = parseBlueprint(r.xml).grids[0].blocks.map((b) => b.subtype);
  assert.equal(subs.filter((s) => s === "GW_BR_Concrete_PanelThickID_1x5").length, 1);
  assert.equal(subs.filter((s) => s === "GW_BR_Concrete_PanelThickID_1x3").length, 1);
  assert.equal(subs.filter((s) => s === "GW_LG_Concrete_Block").length, 40 - 25 - 9);
  assert.equal(r.stats.perPass.platforms.kind, "concrete");
});

// ---- Convert old concrete ----
const gwData = {
  ...blockdata,
  blocks: {
    ...blockdata.blocks,
    "CubeBlock/GW_LG_Concrete_Block": { size: [1, 1, 1], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] },
    "CubeBlock/GW_BR_Light_RampID_1x2": { size: [1, 1, 2], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] },
    "CubeBlock/GW_CondensedArmor_LargeHeavyBlockArmorSlope": { size: [1, 1, 1], comps: { SteelPlate: 1 }, pcu: 1, mounts: [] },
  },
};
const oldBp = bp([
  blk("CubeBlock", "AQD_LG_Concrete_Block", [0, 0, 0]),
  blk("CubeBlock", "AQD_BR_Light_RampID_1x2", [1, 0, 0]),
  blk("CubeBlock", "AQD_Condensed_LargeHeavyBlockArmorSlope", [2, 0, 0]),
  blk("CubeBlock", "LargeBlockArmorBlock", [3, 0, 0]),
]);

test("convertOld alone changes only the IDs: same text, same block count", () => {
  const r = optimize(oldBp, { mode: "vanilla", convertOld: true }, gwData, rules);
  assert.equal(r.xml, oldBp.replace("AQD_LG_", "GW_LG_").replace("AQD_BR_", "GW_BR_").replace("AQD_Condensed_", "GW_CondensedArmor_"));
  assert.deepEqual(ids(r.xml), ["GW_BR_Light_RampID_1x2", "GW_CondensedArmor_LargeHeavyBlockArmorSlope", "GW_LG_Concrete_Block", "LargeBlockArmorBlock"]);
  assert.equal(r.stats.before.blocks, 4);
  assert.equal(r.stats.after.blocks, 4);
  assert.equal(r.stats.mode, "goldens");
  const c = r.stats.perPass.convertOld;
  assert.deepEqual({ changed: c.changed, blocks: c.blocks, components: c.components, byFamily: c.byFamily, unknown: c.unknown }, { changed: 3, blocks: 3, components: 0, byFamily: { br: 1, condensed: 1, basic: 1 }, unknown: [] });
  assert.deepEqual(r.stats.warnings, []);
});

test("convertOld with nothing old in the blueprint says so and changes nothing", () => {
  const r = optimize(xml, { mode: "vanilla", convertOld: true }, gwData, rules);
  assert.equal(r.xml, xml);
  assert.equal(r.stats.perPass.convertOld.changed, 0);
  assert.match(r.stats.warnings[0], /nothing to convert/i);
});

test("convertOld lists IDs it doesn't recognize and leaves them", () => {
  const r = optimize(bp([blk("CubeBlock", "AQD_Mystery_Block", [0, 0, 0]), blk("CubeBlock", "AQD_LG_Concrete_Block", [1, 0, 0])]), { mode: "vanilla", convertOld: true }, gwData, rules);
  assert.deepEqual(ids(r.xml), ["AQD_Mystery_Block", "GW_LG_Concrete_Block"]);
  assert.equal(r.stats.perPass.convertOld.unknown[0].id, "AQD_Mystery_Block");
  assert.ok(r.stats.warnings.some((w) => /AQD_Mystery_Block/.test(w) && /missing in game/.test(w)));
});

test("convertOld runs first, so the other passes work on the new blocks", () => {
  const r = optimize(oldBp, { mode: "goldens", convertOld: true, armor: "toHeavy" }, gwData, rules);
  assert.ok(ids(r.xml).includes("GW_LG_Concrete_Block"));
  assert.ok(ids(r.xml).includes("LargeHeavyBlockArmorBlock"));
  assert.equal(r.stats.perPass.convertOld.changed, 3);
  assert.equal(r.stats.perPass.armor.changed, 1);
});

test("a partly built concrete block has its concrete stack converted too", () => {
  const stock = `<ConstructionStockpile><Items><MyObjectBuilder_StockpileItem><Amount>7</Amount><PhysicalContent xsi:type="MyObjectBuilder_Component"><SubtypeName>AQD_Comp_Concrete</SubtypeName></PhysicalContent></MyObjectBuilder_StockpileItem></Items></ConstructionStockpile>`;
  const one = bp([`<MyObjectBuilder_CubeBlock xsi:type="MyObjectBuilder_CubeBlock"><SubtypeName>AQD_LG_Concrete_Block</SubtypeName><Min x="0" y="0" z="0" />${stock}</MyObjectBuilder_CubeBlock>`]);
  const r = optimize(one, { mode: "vanilla", convertOld: true }, gwData, rules);
  assert.match(r.xml, /<SubtypeName>GW_Concrete<\/SubtypeName>/);
  assert.doesNotMatch(r.xml, /AQD_/);
  assert.equal(r.stats.perPass.convertOld.components, 1);
});
