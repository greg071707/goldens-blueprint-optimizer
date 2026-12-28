// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseBlueprint, serializeBlueprint, removeBlock, addBlock } from "../optimizer/blueprint.mjs";

const xml = fs.readFileSync(new URL("./fixtures/small.sbc", import.meta.url), "utf8");

test("finds every grid with its size", () => {
  const bp = parseBlueprint(xml);
  assert.deepEqual(bp.grids.map((g) => g.size), ["Large", "Small"]);
});

test("reads block id, position, orientation, color and skin with defaults", () => {
  const [g] = parseBlueprint(xml).grids;
  const [a, s, p] = g.blocks;
  assert.equal(a.id, "CubeBlock/LargeBlockArmorBlock");
  assert.deepEqual(a.min, [0, 0, 0]);
  assert.deepEqual(a.orient, { fwd: "Forward", up: "Up" });
  assert.equal(a.color, "0,-0.8,0.55");
  assert.equal(a.skin, "Clean_Armor");
  assert.deepEqual(s.min, [1, 0, -2]);
  assert.deepEqual(s.orient, { fwd: "Down", up: "Left" });
  assert.equal(s.skin, "");
  assert.equal(p.id, "TerminalBlock/ControlPanel");
});

test("round-trips unchanged when nothing is edited", () => {
  const out = serializeBlueprint(parseBlueprint(xml));
  const norm = (s) => s.replace(/\s+/g, " ").replace(/ \/>/g, "/>").trim();
  assert.equal(norm(out), norm(xml));
});

test("removeBlock and addBlock edit the serialized grid", () => {
  const bp = parseBlueprint(xml);
  const g = bp.grids[1];
  removeBlock(g, g.blocks[0]);
  addBlock(g, { type: "ConveyorConnector", subtype: "ConveyorTubeSmall3X", min: [0, 0, 1], orient: { fwd: "Left", up: "Up" }, color: "0,-0.8,0.55", skin: "" });
  const again = parseBlueprint(serializeBlueprint(bp)).grids[1];
  assert.equal(again.blocks.length, 1);
  assert.equal(again.blocks[0].id, "ConveyorConnector/ConveyorTubeSmall3X");
  assert.deepEqual(again.blocks[0].min, [0, 0, 1]);
  assert.deepEqual(again.blocks[0].orient, { fwd: "Left", up: "Up" });
});

test("parsed grids expose add() and remove() for passes", () => {
  const bp = parseBlueprint(xml);
  const g = bp.grids[1];
  g.remove(g.blocks[0]);
  g.add({ type: "ConveyorConnector", subtype: "ConveyorTubeSmall3X", min: [0, 0, 1], orient: { fwd: "Left", up: "Up" }, color: "", skin: "" });
  assert.deepEqual(parseBlueprint(serializeBlueprint(bp)).grids[1].blocks.map((b) => b.subtype), ["ConveyorTubeSmall3X"]);
});

test("rename() changes a block's subtype and keeps its position, color and skin", () => {
  const bp = parseBlueprint(xml);
  const g = bp.grids[0];
  g.rename(g.blocks[0], "CubeBlock/LargeHeavyBlockArmorBlock");
  const b = parseBlueprint(serializeBlueprint(bp)).grids[0].blocks[0];
  assert.equal(b.id, "CubeBlock/LargeHeavyBlockArmorBlock");
  assert.equal(b.skin, "Clean_Armor");
  assert.equal(b.color, "0,-0.8,0.55");
});
