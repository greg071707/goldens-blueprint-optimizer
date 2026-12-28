// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DIRS, axes, footprint, allOrientations } from "../optimizer/orient.mjs";

test("default orientation: local x→Right, y→Up, z→Backward", () => {
  assert.deepEqual(axes({ fwd: "Forward", up: "Up" }), { x: DIRS.Right, y: DIRS.Up, z: DIRS.Backward });
});

test("rotated orientation: Forward=Left, Up=Up gives local x→Forward, z→Right", () => {
  assert.deepEqual(axes({ fwd: "Left", up: "Up" }), { x: DIRS.Forward, y: DIRS.Up, z: DIRS.Right });
});

test("footprint of a 1x1x3 block lies along the Forward axis", () => {
  assert.deepEqual(footprint([1, 1, 3], { fwd: "Forward", up: "Up" }), [1, 1, 3]);
  assert.deepEqual(footprint([1, 1, 3], { fwd: "Left", up: "Up" }), [3, 1, 1]);
  assert.deepEqual(footprint([3, 1, 3], { fwd: "Up", up: "Backward" }), [3, 3, 1]);
});

test("there are 24 valid orientations", () => {
  assert.equal(allOrientations().length, 24);
});
