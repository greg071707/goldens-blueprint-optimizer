// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockData } from "../optimizer/blockdata.mjs";
import { mergeCombo } from "../optimizer/passes/combo.mjs";

const data = new BlockData({
  blocks: {
    "CubeBlock/A": { size: [1, 1, 1], comps: {}, mounts: [] },
    "CubeBlock/B": { size: [1, 1, 1], comps: {}, mounts: [] },
    "CubeBlock/Combo": { size: [1, 1, 2], comps: {}, mounts: [] },
  },
  compMass: {},
});
function grid(list) {
  const g = { size: "Large", blocks: list.map(([sub, min, fwd = "Forward"]) => ({ type: "CubeBlock", subtype: sub, id: `CubeBlock/${sub}`, min, orient: { fwd, up: "Up" }, color: "", skin: "" })) };
  g.remove = (b) => (g.blocks = g.blocks.filter((x) => x !== b));
  g.add = (b) => (g.blocks.push({ ...b, id: `${b.type}/${b.subtype}` }), b);
  return g;
}
const rule = [{ to: "CubeBlock/Combo", parts: ["CubeBlock/A", "CubeBlock/B"] }];

test("does nothing when the rule table is empty", () => {
  const g = grid([["A", [0, 0, 0]], ["B", [0, 0, 1]]]);
  assert.deepEqual(mergeCombo(g, data, []), { replaced: 0, added: 0 });
  assert.equal(g.blocks.length, 2);
});

test("A then B along the combo block's long axis become one combo block", () => {
  // Forward=Forward: local z (long axis) runs toward +z, so A at z=0 then B at z=1
  const g = grid([["A", [0, 0, 0]], ["B", [0, 0, 1]]]);
  assert.deepEqual(mergeCombo(g, data, rule), { replaced: 2, added: 1 });
  assert.deepEqual(g.blocks.map((b) => [b.subtype, b.min.join()]), [["Combo", "0,0,0"]]);
});

test("B then A (wrong order) or different orientations are left alone", () => {
  const g1 = grid([["B", [0, 0, 0]], ["A", [0, 0, 1]]]);
  mergeCombo(g1, data, rule);
  assert.equal(g1.blocks.length, 2);
  const g2 = grid([["A", [0, 0, 0]], ["B", [0, 0, 1], "Left"]]);
  mergeCombo(g2, data, rule);
  assert.equal(g2.blocks.length, 2);
});
