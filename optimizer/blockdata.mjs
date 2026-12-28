// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Lookups over blockdata.json (built by tools/build-blockdata.mjs).
export class BlockData {
  constructor(data) {
    this.blocks = data.blocks || {};
    this.compMass = data.compMass || {};
  }
  has(id) {
    return id in this.blocks;
  }
  /** [x,y,z] in cells, or null if the block is unknown. */
  size(id) {
    return this.blocks[id]?.size || null;
  }
  /** Mass in kg = sum of component masses; 0 if unknown. */
  mass(id) {
    const b = this.blocks[id];
    if (!b) return 0;
    let kg = 0;
    for (const [c, n] of Object.entries(b.comps)) kg += (this.compMass[c] || 0) * n;
    return kg;
  }
  pcu(id) {
    return this.blocks[id]?.pcu || 0;
  }
}

/**
 * Keeps the Golden's Building Blocks Mod (6572679) blocks (GW_ IDs) when blockdata.json is rebuilt from a server
 * mod list that doesn't include that mod yet. Copies GW_ blocks and components from `prev` that `next`
 * lacks. Blocks that `next` does have always win. Returns how many blocks were carried over.
 */
export function carryOverGw(prev, next) {
  let n = 0;
  next.blocks = next.blocks || {};
  next.compMass = next.compMass || {};
  for (const [id, b] of Object.entries(prev?.blocks || {})) {
    if ((id.split("/")[1] || "").startsWith("GW_") && !(id in next.blocks)) {
      next.blocks[id] = b;
      n++;
    }
  }
  for (const [c, m] of Object.entries(prev?.compMass || {})) if (c.startsWith("GW_") && !(c in next.compMass)) next.compMass[c] = m;
  return n;
}
