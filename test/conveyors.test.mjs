// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { mergeConveyors } from "../optimizer/passes/conveyors.mjs";
import { footprint } from "../optimizer/orient.mjs";

const data = new BlockData({
  blocks: {
    // shapes as in the real game data: large tubes connect Top/Bottom and the 3X is 1x3x1
    "ConveyorConnector/ConveyorTube": { size: [1, 1, 1], mounts: ["Bottom", "Top"], comps: {} },
    "ConveyorConnector/ConveyorTube3X": { size: [1, 3, 1], mounts: ["Bottom", "Top"], comps: {} },
    "ConveyorConnector/ConveyorTubeDuct": { size: [1, 1, 1], mounts: ["Right", "Left", "Front", "Top", "Bottom", "Back"], comps: {} },
    "ConveyorConnector/ConveyorTubeDuct3X": { size: [1, 3, 1], mounts: ["Bottom", "Top", "Front", "Left", "Right", "Back"], comps: {} },
  },
  compMass: {},
});
const rules = { conveyor3x: { "ConveyorConnector/ConveyorTube": "ConveyorConnector/ConveyorTube3X", "ConveyorConnector/ConveyorTubeDuct": "ConveyorConnector/ConveyorTubeDuct3X" } };

// A minimal grid stand-in that records adds/removes like the real blueprint module.
function grid(blocks) {
  const g = { size: "Large", blocks: blocks.map((b) => ({ type: "ConveyorConnector", subtype: "ConveyorTube", id: "ConveyorConnector/ConveyorTube", color: "", skin: "", orient: { fwd: "Forward", up: "Up" }, ...b })) };
  g.remove = (b) => (g.blocks = g.blocks.filter((x) => x !== b));
  g.add = (b) => (g.blocks.push({ ...b, id: `${b.type}/${b.subtype}` }), b);
  return g;
}
// Up=Backward puts the tube's connection axis (local y) along grid z
const tubesAlongZ = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ min: [0, 0, i], orient: { fwd: "Up", up: "Backward" }, ...extra }));
const count = (g, sub) => g.blocks.filter((b) => b.subtype === sub).length;

for (const [n, triples, singles] of [[3, 1, 0], [4, 1, 1], [5, 1, 2], [7, 2, 1]]) {
  test(`a straight run of ${n} becomes ${triples} 3-long + ${singles} single`, () => {
    const g = grid(tubesAlongZ(n));
    const r = mergeConveyors(g, data, rules);
    assert.equal(count(g, "ConveyorTube3X"), triples);
    assert.equal(count(g, "ConveyorTube"), singles);
    assert.deepEqual(r, { replaced: triples * 3, added: triples });
  });
}

test("the 3-long starts at the run start and lies along the run", () => {
  const g = grid(tubesAlongZ(3, { orient: { fwd: "Right", up: "Forward" } }));
  mergeConveyors(g, data, rules);
  const t = g.blocks.find((b) => b.subtype === "ConveyorTube3X");
  assert.deepEqual(t.min, [0, 0, 0]);
  assert.deepEqual(footprint([1, 3, 1], t.orient), [1, 1, 3]);
  assert.deepEqual(t.orient, { fwd: "Right", up: "Forward" });
});

test("tubes along x (Forward=Left) merge along x", () => {
  const g = grid([0, 1, 2].map((x) => ({ min: [x, 5, 5], orient: { fwd: "Forward", up: "Left" } })));
  mergeConveyors(g, data, rules);
  const t = g.blocks.find((b) => b.subtype === "ConveyorTube3X");
  assert.deepEqual(t.min, [0, 5, 5]);
  assert.deepEqual(footprint([1, 3, 1], t.orient), [3, 1, 1]);
});

test("tubes side by side (perpendicular to their axis) are not merged", () => {
  const g = grid([0, 1, 2].map((x) => ({ min: [x, 0, 0], orient: { fwd: "Forward", up: "Up" } })));
  mergeConveyors(g, data, rules);
  assert.equal(count(g, "ConveyorTube3X"), 0);
});

test("different colors break a run and keep the color", () => {
  const g = grid([...tubesAlongZ(3, { color: "1,1,1" }), { min: [0, 0, 3], color: "2,2,2" }]);
  mergeConveyors(g, data, rules);
  assert.equal(count(g, "ConveyorTube3X"), 1);
  assert.equal(g.blocks.find((b) => b.subtype === "ConveyorTube3X").color, "1,1,1");
});

test("a gap breaks the run", () => {
  const g = grid([0, 1, 3, 4].map((z) => ({ min: [0, 0, z], orient: { fwd: "Up", up: "Backward" } })));
  mergeConveyors(g, data, rules);
  assert.equal(count(g, "ConveyorTube3X"), 0);
});

test("large ducts (connect on all sides) merge along the 3X's long axis", () => {
  const g = grid(tubesAlongZ(3, { subtype: "ConveyorTubeDuct", id: "ConveyorConnector/ConveyorTubeDuct" }));
  mergeConveyors(g, data, rules);
  assert.equal(count(g, "ConveyorTubeDuct3X"), 1);
});

test("tubes stacked straight up with default orientation (Up=Up) merge vertically", () => {
  const g = grid([0, 1, 2].map((y) => ({ min: [4, y, 4] })));
  mergeConveyors(g, data, rules);
  const t = g.blocks.find((b) => b.subtype === "ConveyorTube3X");
  assert.deepEqual(t.min, [4, 0, 4]);
});
