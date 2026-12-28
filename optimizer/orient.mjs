// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Space Engineers block orientation. A block's local axes are x→Right, y→Up, z→Backward, where
// Right = Forward × Up. Grid directions follow Base6Directions.
export const DIRS = {
  Forward: [0, 0, -1],
  Backward: [0, 0, 1],
  Left: [-1, 0, 0],
  Right: [1, 0, 0],
  Up: [0, 1, 0],
  Down: [0, -1, 0],
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((v) => v || 0);
const neg = (a) => a.map((v) => -v || 0);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const nameOf = (v) => Object.keys(DIRS).find((k) => DIRS[k].every((c, i) => c === v[i]));

/** Grid vectors of the block's local x, y, z axes. */
export function axes(o) {
  const f = DIRS[o.fwd], u = DIRS[o.up];
  return { x: cross(f, u), y: u, z: neg(f) };
}

/** Grid axis index (0=x,1=y,2=z) that a direction vector runs along. */
export const axisOf = (v) => v.findIndex((c) => c !== 0);

/** Size of the block in grid cells along grid x, y, z. */
export function footprint(size, o) {
  const a = axes(o);
  const out = [0, 0, 0];
  [a.x, a.y, a.z].forEach((v, i) => (out[axisOf(v)] = size[i]));
  return out;
}

export function allOrientations() {
  const out = [];
  for (const fwd of Object.keys(DIRS)) for (const up of Object.keys(DIRS)) if (dot(DIRS[fwd], DIRS[up]) === 0) out.push({ fwd, up });
  return out;
}
