// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapOldId, convertOldConcrete } from "../optimizer/convertOld.mjs";

const blk = (sub, extra = "") =>
  `<MyObjectBuilder_CubeBlock xsi:type="MyObjectBuilder_CubeBlock"><SubtypeName>${sub}</SubtypeName><Min x="0" y="0" z="0" />${extra}</MyObjectBuilder_CubeBlock>`;
const stockpile = `<ConstructionStockpile><Items><MyObjectBuilder_StockpileItem><Amount>7</Amount><PhysicalContent xsi:type="MyObjectBuilder_Component"><SubtypeName>AQD_Comp_Concrete</SubtypeName></PhysicalContent></MyObjectBuilder_StockpileItem></Items></ConstructionStockpile>`;
const wrap = (inner) => `<?xml version="1.0"?>\n<Definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n  <CubeBlocks>${inner}</CubeBlocks>\n</Definitions>`;

test("the three block prefixes and the component map to the new mod's IDs", () => {
  assert.deepEqual(mapOldId("AQD_BR_Reinforced_PanelThickID_1x5"), { id: "GW_BR_Reinforced_PanelThickID_1x5", family: "br" });
  assert.deepEqual(mapOldId("AQD_Condensed_LargeHeavyBlockArmorSlope"), { id: "GW_CondensedArmor_LargeHeavyBlockArmorSlope", family: "condensed" });
  assert.deepEqual(mapOldId("AQD_LG_Concrete_Block"), { id: "GW_LG_Concrete_Block", family: "basic" });
  assert.deepEqual(mapOldId("AQD_Comp_Concrete"), { id: "GW_Concrete", family: "component" });
  assert.deepEqual(mapOldId("AQD_BP_StoneIngot_To_Concrete"), { id: "GW_Concrete", family: "component" });
});

test("anything else with AQD_ is not an ID we know", () => {
  assert.equal(mapOldId("AQD_Something"), null);
  assert.equal(mapOldId("AQD_BR_"), null);
  assert.equal(mapOldId("LargeBlockArmorBlock"), null);
});

test("one block from each family plus a partly built block are all converted, nothing else changes", () => {
  const before = wrap(
    blk("AQD_BR_Light_RampID_1x2") + blk("AQD_Condensed_LargeHeavyBlockArmorSlope") + blk("AQD_LG_Concrete_Block") +
    blk("AQD_LG_Concrete_Block", stockpile) + blk("LargeBlockArmorBlock") + blk("AQD_BR_Reinforced_PanelThickID_1x5_S"),
  );
  const r = convertOldConcrete(before);
  assert.equal(r.blocks, 5);
  assert.deepEqual(r.byFamily, { br: 2, condensed: 1, basic: 2 });
  assert.equal(r.components, 1);
  assert.deepEqual(r.unknown, []);
  const expected = before
    .replace("AQD_BR_Light_RampID_1x2", "GW_BR_Light_RampID_1x2")
    .replace("AQD_Condensed_LargeHeavyBlockArmorSlope", "GW_CondensedArmor_LargeHeavyBlockArmorSlope")
    .replaceAll("AQD_LG_Concrete_Block", "GW_LG_Concrete_Block")
    .replace("AQD_Comp_Concrete", "GW_Concrete")
    .replace("AQD_BR_Reinforced_PanelThickID_1x5_S", "GW_BR_Reinforced_PanelThickID_1x5_S");
  assert.equal(r.xml, expected);
  assert.equal((r.xml.match(/<MyObjectBuilder_CubeBlock /g) || []).length, 6, "block count unchanged");
  assert.doesNotMatch(r.xml, /AQD_/);
});

test("an unknown AQD_ ID is left as it is and reported", () => {
  const before = wrap(blk("AQD_Something") + blk("AQD_Something") + blk("AQD_Other_Thing") + blk("AQD_LG_Concrete_Slope"));
  const r = convertOldConcrete(before);
  assert.equal(r.blocks, 1);
  assert.deepEqual(r.unknown, [{ id: "AQD_Something", count: 2 }, { id: "AQD_Other_Thing", count: 1 }]);
  assert.match(r.xml, /<SubtypeName>AQD_Something<\/SubtypeName>/);
  assert.match(r.xml, /<SubtypeName>GW_LG_Concrete_Slope<\/SubtypeName>/);
});

test("only whole tokens match (text that merely contains AQD_ inside a longer word is left alone)", () => {
  const before = wrap(blk("MyAQD_LG_Concrete_Block") + blk("XAQD_BR_Light_Ramp") + blk("1AQD_Comp_Concrete"));
  const r = convertOldConcrete(before);
  assert.equal(r.xml, before);
  assert.equal(r.blocks + r.components, 0);
  assert.deepEqual(r.unknown, []);
});

test("a blueprint with no old blocks comes back byte for byte the same", () => {
  const before = wrap(blk("LargeBlockArmorBlock") + blk("GW_LG_Concrete_Block"));
  const r = convertOldConcrete(before);
  assert.equal(r.xml, before);
  assert.equal(r.blocks, 0);
  assert.equal(r.components, 0);
});

test("the conversion is idempotent", () => {
  const once = convertOldConcrete(wrap(blk("AQD_BR_Heavy_RampID_1x3") + stockpile)).xml;
  const twice = convertOldConcrete(once);
  assert.equal(twice.xml, once);
  assert.equal(twice.blocks + twice.components, 0);
});

test("round trip: a converted blueprint parses and serializes like the others", async () => {
  const fs = await import("node:fs");
  const { parseBlueprint, serializeBlueprint } = await import("../optimizer/blueprint.mjs");
  const base = fs.readFileSync(new URL("./fixtures/small.sbc", import.meta.url), "utf8");
  const old = base.replace("<SubtypeName>LargeBlockArmorBlock</SubtypeName>", "<SubtypeName>AQD_LG_Concrete_Block</SubtypeName>");
  assert.notEqual(old, base, "fixture must contain a block to swap");
  const r = convertOldConcrete(old);
  assert.equal(r.blocks, 1);
  const before = parseBlueprint(old), after = parseBlueprint(r.xml);
  assert.deepEqual(after.grids.map((g) => g.blocks.length), before.grids.map((g) => g.blocks.length));
  assert.ok(after.grids[0].blocks.some((b) => b.id === "CubeBlock/GW_LG_Concrete_Block"));
  const again = serializeBlueprint(parseBlueprint(serializeBlueprint(after)));
  assert.equal(again, serializeBlueprint(after));
});
