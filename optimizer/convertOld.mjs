// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// "Convert old concrete": rewrites the old AQD concrete IDs in a blueprint to the new
// "Golden's Building Blocks Mod (6572679)" mod's IDs. Plain text work on the blueprint XML (no parsing), so
// everything that isn't an old ID is left byte for byte as it was.
//
//   AQD_BR_...         → GW_BR_...                 (ramps, extenders, panels, all variants)
//   AQD_Condensed_...  → GW_CondensedArmor_...     (the condensed heavy armor line)
//   AQD_LG_...         → GW_LG_...                 (basic concrete shapes)
//   AQD_Comp_Concrete  → GW_Concrete               (concrete component, in unfinished blocks)
//   AQD_BP_StoneIngot_To_Concrete → GW_Concrete    (assembler queue; harmless)
//
// Whole tokens only. Any other AQD_ token is left alone and reported as unknown.

const TOKEN = /(?<![A-Za-z0-9_])AQD_[A-Za-z0-9_]+/g;

const PREFIX_RULES = [
  { from: "AQD_BR_", to: "GW_BR_", family: "br" },
  { from: "AQD_Condensed_", to: "GW_CondensedArmor_", family: "condensed" },
  { from: "AQD_LG_", to: "GW_LG_", family: "basic" },
];
const EXACT_RULES = {
  AQD_Comp_Concrete: "GW_Concrete",
  AQD_BP_StoneIngot_To_Concrete: "GW_Concrete",
};

/** @returns {{id: string, family: "br"|"condensed"|"basic"|"component"}|null} null = not an ID we know. */
export function mapOldId(token) {
  if (EXACT_RULES[token]) return { id: EXACT_RULES[token], family: "component" };
  for (const r of PREFIX_RULES) if (token.startsWith(r.from) && token.length > r.from.length) return { id: r.to + token.slice(r.from.length), family: r.family };
  return null;
}

/**
 * @param {string} xml bp.sbc text
 * @returns {{xml: string, blocks: number, components: number, byFamily: {br: number, condensed: number, basic: number}, unknown: {id: string, count: number}[]}}
 */
export function convertOldConcrete(xml) {
  const byFamily = { br: 0, condensed: 0, basic: 0 };
  let components = 0;
  const unknown = new Map();
  const out = String(xml).replace(TOKEN, (token) => {
    const m = mapOldId(token);
    if (!m) {
      unknown.set(token, (unknown.get(token) || 0) + 1);
      return token;
    }
    if (m.family === "component") components++;
    else byFamily[m.family]++;
    return m.id;
  });
  return {
    xml: out,
    blocks: byFamily.br + byFamily.condensed + byFamily.basic,
    components,
    byFamily,
    unknown: [...unknown].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
  };
}
