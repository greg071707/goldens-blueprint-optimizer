import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { mergeConveyors } from "../optimizer/passes/conveyors.mjs";
import { footprint } from "../optimizer/orient.mjs";

const data = new BlockData({
  blocks: {
    "ConveyorConnector/ConveyorTube": { size: [1, 1, 1], mounts: ["Front", "Back"], comps: {} },
    "ConveyorConnector/ConveyorTube3X": { size: [1, 1, 3], mounts: ["Front", "Back"], comps: {} },
  },
  compMass: {},
});
const rules = { conveyor3x: { "ConveyorConnector/ConveyorTube": "ConveyorConnector/ConveyorTube3X" } };

// A minimal grid stand-in that records adds/removes like the real blueprint module.
function grid(blocks) {
  const g = { size: "Large", blocks: blocks.map((b) => ({ type: "ConveyorConnector", subtype: "ConveyorTube", id: "ConveyorConnector/ConveyorTube", color: "", skin: "", orient: { fwd: "Forward", up: "Up" }, ...b })) };
  g.remove = (b) => (g.blocks = g.blocks.filter((x) => x !== b));
  g.add = (b) => (g.blocks.push({ ...b, id: `${b.type}/${b.subtype}` }), b);
  return g;
}
const tubesAlongZ = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ min: [0, 0, i], ...extra }));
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
  const g = grid(tubesAlongZ(3, { orient: { fwd: "Backward", up: "Right" } }));
  mergeConveyors(g, data, rules);
  const t = g.blocks.find((b) => b.subtype === "ConveyorTube3X");
  assert.deepEqual(t.min, [0, 0, 0]);
  assert.deepEqual(footprint([1, 1, 3], t.orient), [1, 1, 3]);
  assert.equal(t.orient.up, "Right");
});

test("tubes along x (Forward=Left) merge along x", () => {
  const g = grid([0, 1, 2].map((x) => ({ min: [x, 5, 5], orient: { fwd: "Left", up: "Up" } })));
  mergeConveyors(g, data, rules);
  const t = g.blocks.find((b) => b.subtype === "ConveyorTube3X");
  assert.deepEqual(t.min, [0, 5, 5]);
  assert.deepEqual(footprint([1, 1, 3], t.orient), [3, 1, 1]);
});

test("tubes side by side (perpendicular to their axis) are not merged", () => {
  const g = grid([0, 1, 2].map((x) => ({ min: [x, 0, 0] })));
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
  const g = grid([{ min: [0, 0, 0] }, { min: [0, 0, 1] }, { min: [0, 0, 3] }, { min: [0, 0, 4] }]);
  mergeConveyors(g, data, rules);
  assert.equal(count(g, "ConveyorTube3X"), 0);
});
