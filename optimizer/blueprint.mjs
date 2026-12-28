// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Reads and writes Space Engineers blueprint XML (bp.sbc). Blocks keep a reference to their XML
// element, so anything the optimizer doesn't touch is written back exactly as it was.
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

const XSI = "http://www.w3.org/2001/XMLSchema-instance";
const kids = (el, name) => {
  const out = [];
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && (!name || n.nodeName === name)) out.push(n);
  return out;
};
const kid = (el, name) => kids(el, name)[0];
const text = (el, name) => (kid(el, name)?.textContent || "").trim();

function readBlock(el) {
  const type = (el.getAttributeNS(XSI, "type") || el.getAttribute("xsi:type") || "MyObjectBuilder_CubeBlock").replace(/^MyObjectBuilder_/, "");
  const subtype = text(el, "SubtypeName");
  const m = kid(el, "Min");
  const o = kid(el, "BlockOrientation");
  const c = kid(el, "ColorMaskHSV");
  return {
    type,
    subtype,
    id: `${type}/${subtype}`,
    min: m ? ["x", "y", "z"].map((k) => Number(m.getAttribute(k) || 0)) : [0, 0, 0],
    orient: { fwd: o?.getAttribute("Forward") || "Forward", up: o?.getAttribute("Up") || "Up" },
    color: c ? ["x", "y", "z"].map((k) => c.getAttribute(k) || "0").join(",") : "",
    skin: text(el, "SkinSubtypeId"),
    el,
  };
}

/** @returns {{doc: Document, grids: {size: "Large"|"Small", el: Element, blocks: object[]}[]}} */
export function parseBlueprint(xml) {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const grids = [];
  for (const g of Array.from(doc.getElementsByTagName("CubeGrid"))) {
    const list = kid(g, "CubeBlocks");
    const grid = { size: text(g, "GridSizeEnum") || "Large", el: g, list, blocks: list ? kids(list).map(readBlock) : [] };
    grid.add = (b) => addBlock(grid, b);
    grid.remove = (b) => removeBlock(grid, b);
    grid.rename = (b, id) => renameBlock(b, id);
    grids.push(grid);
  }
  return { doc, grids };
}

export function serializeBlueprint(bp) {
  return new XMLSerializer().serializeToString(bp.doc);
}

export function removeBlock(grid, block) {
  const prev = block.el.previousSibling;
  if (prev && prev.nodeType === 3 && !prev.nodeValue.trim()) prev.parentNode.removeChild(prev);
  block.el.parentNode.removeChild(block.el);
  grid.blocks = grid.blocks.filter((b) => b !== block);
}

/** Adds a new block: {type, subtype, min:[x,y,z], orient:{fwd,up}, color:"h,s,v"|"", skin:""}. */
export function addBlock(grid, b) {
  const doc = grid.el.ownerDocument;
  const el = doc.createElement("MyObjectBuilder_CubeBlock");
  el.setAttributeNS(XSI, "xsi:type", `MyObjectBuilder_${b.type}`);
  const child = (name, attrs, value) => {
    const c = doc.createElement(name);
    for (const [k, v] of Object.entries(attrs || {})) c.setAttribute(k, String(v));
    if (value !== undefined) c.appendChild(doc.createTextNode(value));
    el.appendChild(c);
  };
  child("SubtypeName", null, b.subtype);
  child("Min", { x: b.min[0], y: b.min[1], z: b.min[2] });
  child("BlockOrientation", { Forward: b.orient.fwd, Up: b.orient.up });
  if (b.color) {
    const [x, y, z] = b.color.split(",");
    child("ColorMaskHSV", { x, y, z });
  }
  if (b.skin) child("SkinSubtypeId", null, b.skin);
  if (!grid.list) {
    grid.list = doc.createElement("CubeBlocks");
    grid.el.appendChild(grid.list);
  }
  grid.list.appendChild(el);
  const block = readBlock(el);
  grid.blocks.push(block);
  return block;
}

/** Changes a block to another subtype of the same type (e.g. light → heavy armor), in place. */
export function renameBlock(block, id) {
  const [type, subtype] = id.split("/");
  if (type !== block.type) throw new Error(`rename across types: ${block.id} → ${id}`);
  const el = kid(block.el, "SubtypeName");
  while (el.firstChild) el.removeChild(el.firstChild);
  el.appendChild(el.ownerDocument.createTextNode(subtype));
  block.subtype = subtype;
  block.id = id;
}
