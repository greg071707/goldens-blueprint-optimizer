// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { placePlatforms } from "../optimizer/passes/platforms.mjs";
import { footprint } from "../optimizer/orient.mjs";

const data = new BlockData({
  blocks: {
    "CubeBlock/LargeBlockArmorBlock": { size: [1, 1, 1], comps: {}, mounts: [] },
    "CubeBlock/LargeBlockArmorSlope": { size: [1, 1, 1], comps: {}, mounts: [] },
    "CubeBlock/LargeBlockStructural_Platform": { size: [5, 1, 5], comps: {}, mounts: [] },
    "CubeBlock/LargeBlockFloorSlab": { size: [3, 1, 3], comps: {}, mounts: [] },
  },
  compMass: {},
});
// real game sizes: the large platform is 5x5, the large floor slab 3x3; biggest first
const rules = { platforms: { Large: { from: ["CubeBlock/LargeBlockArmorBlock"], to: ["CubeBlock/LargeBlockStructural_Platform", "CubeBlock/LargeBlockFloorSlab"] } } };

function grid(cells, extra = () => ({})) {
  const g = { size: "Large", blocks: cells.map((min) => ({ type: "CubeBlock", subtype: "LargeBlockArmorBlock", id: "CubeBlock/LargeBlockArmorBlock", min, orient: { fwd: "Forward", up: "Up" }, color: "", skin: "", ...extra(min) })) };
  g.remove = (b) => (g.blocks = g.blocks.filter((x) => x !== b));
  g.add = (b) => (g.blocks.push({ ...b, id: `${b.type}/${b.subtype}` }), b);
  return g;
}
const sheet = (n, y = 0) => { const c = []; for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) c.push([x, y, z]); return c; };
const plats = (g) => g.blocks.filter((b) => b.subtype === "LargeBlockStructural_Platform" || b.subtype === "LargeBlockFloorSlab");
const big = (g) => g.blocks.filter((b) => b.subtype === "LargeBlockStructural_Platform");

test("a flat 3x3 sheet of light armor cubes becomes one 3x3 floor slab lying flat", () => {
  const g = grid(sheet(3));
  assert.deepEqual(placePlatforms(g, data, rules), { replaced: 9, added: 1 });
  const [p] = plats(g);
  assert.equal(p.subtype, "LargeBlockFloorSlab");
  assert.deepEqual(p.min, [0, 0, 0]);
  assert.deepEqual(footprint([3, 1, 3], p.orient), [3, 1, 3]);
  assert.equal(g.blocks.length, 1);
});

test("a 5x5 sheet becomes one 5x5 platform", () => {
  const g = grid(sheet(5));
  assert.deepEqual(placePlatforms(g, data, rules), { replaced: 25, added: 1 });
  assert.equal(big(g).length, 1);
  assert.equal(g.blocks.length, 1);
});

test("an 8x5 sheet becomes one 5x5 platform plus one 3x3 floor slab, 6 cubes left", () => {
  const c = []; for (let x = 0; x < 8; x++) for (let z = 0; z < 5; z++) c.push([x, 0, z]);
  const g = grid(c);
  placePlatforms(g, data, rules);
  assert.equal(big(g).length, 1);
  assert.equal(plats(g).length, 2);
  assert.equal(g.blocks.length, 2 + 40 - 25 - 9);
});

test("a 6x6 sheet takes four 3x3 slabs when that saves more blocks than one 5x5", () => {
  const g = grid(sheet(6));
  placePlatforms(g, data, rules);
  assert.equal(g.blocks.length, 4);
});

test("a vertical 3x3 wall gets a platform standing on its edge", () => {
  const cells = []; for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) cells.push([x, y, 7]);
  const g = grid(cells);
  placePlatforms(g, data, rules);
  const [p] = plats(g);
  assert.equal(p.subtype, "LargeBlockFloorSlab");
  assert.deepEqual(footprint([3, 1, 3], p.orient), [3, 3, 1]);
  assert.deepEqual(p.min, [0, 0, 7]);
});

test("mixed colors don't merge", () => {
  const g = grid(sheet(3), (m) => ({ color: m[0] === 1 && m[2] === 1 ? "9,9,9" : "" }));
  placePlatforms(g, data, rules);
  assert.equal(plats(g).length, 0);
});

test("slopes are never part of a platform", () => {
  const g = grid(sheet(3), (m) => (m.join() === "1,0,1" ? { subtype: "LargeBlockArmorSlope", id: "CubeBlock/LargeBlockArmorSlope" } : {}));
  placePlatforms(g, data, rules);
  assert.equal(plats(g).length, 0);
});

test("a thick wall (armor right behind the sheet) is left alone", () => {
  const g = grid([...sheet(3, 0), ...sheet(3, 1)]);
  placePlatforms(g, data, rules);
  assert.equal(plats(g).length, 0);
});

test("a sheet with something else (not armor) under it still converts", () => {
  const g = grid(sheet(3));
  g.blocks.push({ type: "TerminalBlock", subtype: "ControlPanel", id: "TerminalBlock/ControlPanel", min: [1, -1, 1], orient: { fwd: "Forward", up: "Up" }, color: "", skin: "" });
  placePlatforms(g, data, rules);
  assert.equal(plats(g).length, 1);
  assert.ok(g.blocks.some((b) => b.subtype === "ControlPanel"));
});
