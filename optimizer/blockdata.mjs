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
