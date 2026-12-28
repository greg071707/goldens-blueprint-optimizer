// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BlockData } from "../optimizer/blockdata.mjs";
import { applyBrass, brassArmorPairs, splitRun } from "../optimizer/passes/brass.mjs";
import { footprint } from "../optimizer/orient.mjs";
import { optimize } from "../optimizer/index.mjs";
import { parseBlueprint, serializeBlueprint } from "../optimizer/blueprint.mjs";

// The real block data, so the BRASS IDs, sizes and small-grid _S blocks are the mod's own.
const raw = JSON.parse(fs.readFileSync(new URL("../blockdata.json", import.meta.url), "utf8"));
const data = new BlockData(raw);
const rules = JSON.parse(fs.readFileSync(new URL("../optimizer-rules.json", import.meta.url), "utf8"));

function grid(size, cells, sub, extra = () => ({})) {
  const g = { size, blocks: cells.map((min) => ({ type: "CubeBlock", subtype: sub, id: `CubeBlock/${sub}`, min, orient: { fwd: "Forward", up: "Up" }, color: "", skin: "", ...extra(min) })) };
  g.remove = (b) => (g.blocks = g.blocks.filter((x) => x !== b));
  g.add = (b) => (g.blocks.push({ ...b, id: `${b.type}/${b.subtype}` }), b);
  return g;
}
const line = (n, ax = 2) => Array.from({ length: n }, (_, i) => { const c = [0, 0, 0]; c[ax] = i; return c; });
const sheet = (n) => { const c = []; for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) c.push([x, 0, z]); return c; };
const subs = (g) => g.blocks.map((b) => b.subtype).sort();

test("the mod's BRASS shapes are in the block data", () => {
  for (const id of ["GW_BR_Light_BlockExtenderID_1x8", "GW_BR_Heavy_PanelThickID_1x5", "GW_BR_Light_BlockExtenderID_1x2_S", "GW_BR_Heavy_PanelThickID_1x8_S", "GW_BR_Reinforced_BlockExtenderID_1x4"])
    assert.ok(data.has(`CubeBlock/${id}`), id);
});

test("splitRun uses the biggest extenders first and leaves a single cube alone", () => {
  const L = [8, 7, 6, 5, 4, 3, 2];
  assert.deepEqual(splitRun(1, L), []);
  assert.deepEqual(splitRun(5, L), [5]);
  assert.deepEqual(splitRun(9, L), [8]);
  assert.deepEqual(splitRun(10, L), [8, 2]);
  assert.deepEqual(splitRun(17, L), [8, 8]);
});

test("a straight run of 5 large light cubes becomes one 1x5 Block Extender along the run", () => {
  for (const ax of [0, 1, 2]) {
    const g = grid("Large", line(5, ax), "LargeBlockArmorBlock");
    const r = applyBrass(g, data);
    assert.deepEqual(r.extenders, { replaced: 5, added: 1 });
    const [e] = g.blocks;
    assert.equal(e.subtype, "GW_BR_Light_BlockExtenderID_1x5");
    assert.deepEqual(e.min, [0, 0, 0]);
    assert.equal(footprint(data.size(e.id), e.orient)[ax], 5, `axis ${ax}`);
  }
});

test("a run of 10 heavy cubes becomes a 1x8 and a 1x2", () => {
  const g = grid("Large", line(10), "LargeHeavyBlockArmorBlock");
  applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_BR_Heavy_BlockExtenderID_1x2", "GW_BR_Heavy_BlockExtenderID_1x8"]);
});

test("a flat 5x5 sheet of heavy cubes becomes one 5x5 Thick panel", () => {
  const g = grid("Large", sheet(5), "LargeHeavyBlockArmorBlock");
  const r = applyBrass(g, data);
  assert.deepEqual(r.panels, { replaced: 25, added: 1 });
  assert.deepEqual(subs(g), ["GW_BR_Heavy_PanelThickID_1x5"]);
  assert.deepEqual(footprint(data.size(g.blocks[0].id), g.blocks[0].orient), [5, 1, 5]);
});

test("small grids get the _S BRASS blocks", () => {
  const g = grid("Small", [...line(3), ...sheet(4).map(([x, y, z]) => [x + 10, y, z])], "SmallBlockArmorBlock");
  applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_BR_Light_BlockExtenderID_1x3_S", "GW_BR_Light_PanelThickID_1x4_S"]);
});

test("small heavy armor uses the heavy _S line", () => {
  const g = grid("Small", line(4), "SmallHeavyBlockArmorBlock");
  applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_BR_Heavy_BlockExtenderID_1x4_S"]);
});

test("concrete cubes use their own tier's BRASS line (large grid)", () => {
  const g = grid("Large", line(4), "GW_LG_ReinforcedConcrete_Block");
  applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_BR_Reinforced_BlockExtenderID_1x4"]);
});

test("different colors or skins never merge", () => {
  const g = grid("Large", line(4), "LargeBlockArmorBlock", (m) => ({ color: m[2] < 2 ? "0,0,0" : "0.5,0,0" }));
  applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_BR_Light_BlockExtenderID_1x2", "GW_BR_Light_BlockExtenderID_1x2"]);
  const colors = g.blocks.map((b) => b.color).sort();
  assert.deepEqual(colors, ["0,0,0", "0.5,0,0"]);
});

test("a solid 2x2x4 chunk (too thick for panels) becomes four 1x4 extenders, no overlaps", () => {
  const cells = [];
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 4; z++) cells.push([x, y, z]);
  const g = grid("Large", cells, "LargeBlockArmorBlock");
  const r = applyBrass(g, data);
  assert.deepEqual(r.panels, { replaced: 0, added: 0 });
  assert.deepEqual(subs(g), Array(4).fill("GW_BR_Light_BlockExtenderID_1x4"));
  const covered = new Set();
  for (const b of g.blocks) {
    const fp = footprint(data.size(b.id), b.orient);
    for (let dx = 0; dx < fp[0]; dx++) for (let dy = 0; dy < fp[1]; dy++) for (let dz = 0; dz < fp[2]; dz++) {
      const k = [b.min[0] + dx, b.min[1] + dy, b.min[2] + dz].join();
      assert.ok(!covered.has(k), `overlap at ${k}`);
      covered.add(k);
    }
  }
  assert.equal(covered.size, 16);
});

test("slopes, single cubes and other blocks are left alone", () => {
  const g = grid("Large", [[0, 0, 0]], "LargeBlockArmorBlock");
  g.blocks.push({ type: "CubeBlock", subtype: "LargeBlockArmorSlope", id: "CubeBlock/LargeBlockArmorSlope", min: [0, 0, 1], orient: { fwd: "Forward", up: "Up" }, color: "", skin: "" });
  const r = applyBrass(g, data);
  assert.deepEqual(r, { panels: { replaced: 0, added: 0 }, extenders: { replaced: 0, added: 0 }, aluminum: 0 });
  assert.deepEqual(subs(g), ["LargeBlockArmorBlock", "LargeBlockArmorSlope"]);
});

test("BRASS light and heavy shapes pair up for the armor pass, both grid sizes", () => {
  const p = brassArmorPairs(data);
  assert.equal(p["CubeBlock/GW_BR_Light_RampID_1x3"], "CubeBlock/GW_BR_Heavy_RampID_1x3");
  assert.equal(p["CubeBlock/GW_BR_Light_PanelThickID_1x5_S"], "CubeBlock/GW_BR_Heavy_PanelThickID_1x5_S");
});

// ---- through optimize() ----
const blk = (sub, [x, y, z]) => `<MyObjectBuilder_CubeBlock xsi:type="MyObjectBuilder_CubeBlock"><SubtypeName>${sub}</SubtypeName><Min x="${x}" y="${y}" z="${z}" /><BlockOrientation Forward="Forward" Up="Up" /></MyObjectBuilder_CubeBlock>`;
const gridXml = (size, blocks) => `<CubeGrid><GridSizeEnum>${size}</GridSizeEnum><CubeBlocks>${blocks.join("")}</CubeBlocks></CubeGrid>`;
const bp = (grids) => `<?xml version="1.0"?><Definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><ShipBlueprints><ShipBlueprint><CubeGrids>${grids.join("")}</CubeGrids></ShipBlueprint></ShipBlueprints></Definitions>`;
const xml = bp([
  gridXml("Large", [...sheet(5).map((c) => blk("LargeBlockArmorBlock", c)), ...line(6).map(([x, y, z]) => blk("LargeHeavyBlockArmorBlock", [x + 20, y, z]))]),
  gridXml("Small", line(3).map((c) => blk("SmallBlockArmorBlock", c))),
]);

test("optimize: Golden's mode with BRASS shapes on large and small grids", () => {
  const r = optimize(xml, { mode: "goldens", brass: true }, raw, rules);
  const g = parseBlueprint(r.xml).grids;
  assert.deepEqual(g[0].blocks.map((b) => b.subtype).sort(), ["GW_BR_Heavy_BlockExtenderID_1x6", "GW_BR_Light_PanelThickID_1x5"]);
  assert.deepEqual(g[1].blocks.map((b) => b.subtype), ["GW_BR_Light_BlockExtenderID_1x3_S"]);
  assert.equal(r.stats.before.blocks, 34);
  assert.equal(r.stats.after.blocks, 3);
  assert.deepEqual(r.stats.perPass.brass, { replaced: 34, added: 3, panels: { replaced: 25, added: 1 }, extenders: { replaced: 9, added: 2 }, aluminum: 0 });
  // the result reads back and serializes stably
  const again = serializeBlueprint(parseBlueprint(r.xml));
  assert.equal(serializeBlueprint(parseBlueprint(again)), again);
});

test("optimize: BRASS is Golden's-only, vanilla mode ignores it", () => {
  const r = optimize(xml, { mode: "vanilla", brass: true }, raw, rules);
  assert.equal(r.stats.perPass.brass, undefined);
  assert.equal(r.stats.after.blocks, 34);
});

test("optimize: BRASS takes the flat areas before Platforms", () => {
  const r = optimize(xml, { mode: "goldens", brass: true, platforms: true }, raw, rules);
  assert.equal(r.stats.perPass.platforms.added, 0);
  assert.equal(r.stats.perPass.brass.panels.added, 1);
});

test("optimize: old concrete converts first, then BRASS merges it", () => {
  const old = bp([gridXml("Large", line(4).map((c) => blk("AQD_LG_ReinforcedConcrete_Block", c)))]);
  const r = optimize(old, { mode: "goldens", convertOld: true, brass: true }, raw, rules);
  assert.deepEqual(parseBlueprint(r.xml).grids[0].blocks.map((b) => b.subtype), ["GW_BR_Reinforced_BlockExtenderID_1x4"]);
});

test("aluminum armor (GW Modded Blocks & Ores) uses its own BRASS line on large and small grids", () => {
  const g = grid("Large", sheet(5), "GW_AL_LargeBlockArmorBlock");
  const r = applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_AL_GW_BR_Light_PanelThickID_1x5"]);
  assert.equal(r.aluminum, 1);
  const s = grid("Small", line(4), "GW_AL_SmallBlockArmorBlock");
  const rs = applyBrass(s, data);
  assert.deepEqual(subs(s), ["GW_AL_GW_BR_Light_BlockExtenderID_1x4_S"]);
  assert.equal(rs.aluminum, 1);
});

test("steel armor next to aluminum armor stays in its own line", () => {
  const g = grid("Large", line(6), "LargeBlockArmorBlock", (min) => (min[2] >= 3 ? { subtype: "GW_AL_LargeBlockArmorBlock", id: "CubeBlock/GW_AL_LargeBlockArmorBlock" } : {}));
  const r = applyBrass(g, data);
  assert.deepEqual(subs(g), ["GW_AL_GW_BR_Light_BlockExtenderID_1x3", "GW_BR_Light_BlockExtenderID_1x3"]);
  assert.equal(r.aluminum, 1);
});

test("aluminum conveyors merge into aluminum 3-long conveyors", () => {
  for (const a of ["ConveyorTube", "ConveyorTubeSmall", "ConveyorTubeDuct", "ConveyorTubeDuctSmall", "LargeBlockConveyorPipeSeamless"]) {
    const from = `ConveyorConnector/GW_LW_${a}`, to = rules.conveyor3x[from];
    assert.equal(to, `ConveyorConnector/GW_LW_${a}3X`);
    assert.ok(data.has(from) && data.has(to), a);
    assert.equal(Math.max(...data.size(to)), 3);
  }
});
