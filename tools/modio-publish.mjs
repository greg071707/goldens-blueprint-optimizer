// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Publishes an optimized blueprint to mod.io under the bot account, crediting the original.
import JSZip from "jszip";
import { CONCRETE_VARIANTS } from "../optimizer/passes/concrete.mjs";

const BASE = (process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1").replace(/\/+$/, "");
const GAME = 264;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n = (v) => Math.round(v).toLocaleString("en-US");
const stripLinks = (s) => String(s ?? "").replace(/https?:\/\/\S+|www\.\S+|\S+@\S+/g, "").replace(/\.(io|com|net|org)\b/gi, "");

// The new concrete/BRASS mod as players find it on mod.io.
export const MOD_NAME = "Golden's Building Blocks Mod";
export const MOD_ID = 6572679;
// Aluminum armor, aluminum conveyors and more.
export const BLOCKS_ORES_NAME = "GW Modded Blocks & Ores";
export const BLOCKS_ORES_ID = 6582790;

const OTHER_PASSES = (stats) => Object.entries(stats?.perPass || {}).some(([k, p]) => k !== "convertOld" && (p.changed || p.added));
const CONVERTED = (stats) => !!stats?.perPass?.convertOld?.changed;

export function publishName(original, stats) {
  const tail = CONVERTED(stats) ? (OTHER_PASSES(stats) ? " (Optimized, New Concrete)" : " (New Concrete)") : " (Optimized)";
  return original.name.slice(0, 50 - tail.length).trim() + tail;
}

export function summaryText(original, requester, stats) {
  const convertedOnly = CONVERTED(stats) && !OTHER_PASSES(stats);
  const s = convertedOnly
    ? `Converted copy of "${stripLinks(original.name)}" by ${stripLinks(original.author)}, requested by ${stripLinks(requester)} on the Golden's Wasteland Blueprint Optimizer: old AQD concrete blocks changed to ${MOD_NAME}. Not the original; all credit to the creator.`
    : `Re-optimized copy of "${stripLinks(original.name)}" by ${stripLinks(original.author)}, requested by ${stripLinks(requester)} on the Golden's Wasteland Blueprint Optimizer. Not the original; all credit to the creator.`;
  return s.length <= 250 ? s : s.slice(0, 247) + "...";
}

export function changeLines(stats) {
  const p = stats.perPass || {}, out = [];
  if (p.conveyors?.added) out.push(`${n(p.conveyors.replaced)} conveyors → ${n(p.conveyors.added)} 3-long conveyors`);
  if (p.platforms?.added && p.platforms.kind === "concrete") out.push(`${n(p.platforms.replaced)} concrete blocks → ${n(p.platforms.added)} Thick concrete panels (5x5 and 3x3)`);
  else if (p.platforms?.added) out.push(`${n(p.platforms.replaced)} light armor blocks → ${n(p.platforms.added)} platforms/floor slabs`);
  if (p.brass?.panels?.added) out.push(`${n(p.brass.panels.replaced)} armor/concrete blocks → ${n(p.brass.panels.added)} BRASS Thick panels`);
  if (p.brass?.extenders?.added) out.push(`${n(p.brass.extenders.replaced)} armor/concrete blocks → ${n(p.brass.extenders.added)} BRASS Block Extenders`);
  if (p.combo?.added) out.push(`${n(p.combo.replaced)} blocks → ${n(p.combo.added)} Golden's 1x2 blocks`);
  if (p.armor?.changed) out.push(`${n(p.armor.changed)} armor blocks converted (light ↔ heavy)`);
  if (p.convertOld?.changed) out.push(`${n(p.convertOld.blocks)} old concrete blocks converted to ${MOD_NAME}` + (p.convertOld.components ? ` (and ${n(p.convertOld.components)} concrete stacks in unfinished blocks)` : ""));
  if (p.concrete?.changed) out.push(`${n(p.concrete.changed)} armor blocks → ${CONCRETE_VARIANTS[p.concrete.variant]?.label || "concrete"} (${MOD_NAME})`);
  if (p.targetMass?.changed) out.push(`${n(p.targetMass.changed)} armor blocks converted to reach a target weight`);
  return out;
}

// How long a copy stays on mod.io (owner's rule, 2026-12-05): the player picks 1 hour (default)
// up to never (0) on a slider; the stops are below and in index.html. Copies on a player's own account can only be timed while the publishing run is
// still going (GitHub caps a run at 6 hours), because their sign-in is never stored: up to 3 hours.
export const EXPIRE_MINUTES = 60;
export const EXPIRE_CHOICES = [60, 120, 180, 360, 720, 1440, 2880, 4320, 10080, 20160, 43200, 0];
export const PLAYER_MAX_MINUTES = 180;
export const EXPIRY_MARK = "deleted automatically";
const utc = (d) => new Date(d).toISOString().slice(0, 16).replace("T", " ") + " UTC";
/** The delete time written in a copy's description, as a Date, or null. Used by the bot-account sweep. */
export function expiryFromDescription(text) {
  const m = /deleted automatically at (\d{4}-\d\d-\d\d \d\d:\d\d) UTC/.exec(String(text || ""));
  return m ? new Date(m[1].replace(" ", "T") + ":00Z") : null;
}

export function descriptionHtml(original, requester, stats, expiresAt) {
  const b = stats.before, a = stats.after;
  const changes = changeLines(stats).map((l) => `<li>${esc(l)}</li>`).join("") || "<li>No blocks changed.</li>";
  const convertedOnly = CONVERTED(stats) && !OTHER_PASSES(stats);
  return [
    convertedOnly
      ? `<p><b>Converted copy.</b> This blueprint was converted on the Golden's Wasteland Blueprint Optimizer at the request of <b>${esc(requester)}</b>. It is not the original.</p>`
      : `<p><b>Re-optimized copy.</b> This blueprint was re-optimized on the Golden's Wasteland Blueprint Optimizer at the request of <b>${esc(requester)}</b>. It is not the original.</p>`,
    `<p><b>Original build:</b> <a href="${esc(original.url)}">${esc(original.name)}</a> by <b>${esc(original.author)}</b>. All credit for the design goes to them.</p>`,
    `<p><b>Changes:</b></p><ul>${changes}</ul>`,
    `<p>Blocks ${n(b.blocks)} → ${n(a.blocks)}, PCU ${n(b.pcu)} → ${n(a.pcu)}, mass ${n(b.mass)} kg → ${n(a.mass)} kg.</p>`,
    CONVERTED(stats) ? `<p><b>Converted from the old AQD concrete IDs to ${MOD_NAME} (mod.io ${MOD_ID}). Needs that mod.</b></p>` : "",
    stats.perPass?.brass?.added ? `<p><b>BRASS shapes:</b> uses Block Extenders and Thick panels from ${MOD_NAME} (mod.io ${MOD_ID}). Needs that mod to load.</p>` : "",
    stats.perPass?.brass?.aluminum ? `<p><b>Aluminum BRASS shapes:</b> aluminum armor was merged into aluminum Block Extenders and Thick panels from ${esc(BLOCKS_ORES_NAME)} (mod.io ${BLOCKS_ORES_ID}). Needs that mod to load.</p>` : "",
    stats.perPass?.concrete?.changed ? `<p><b>Concrete:</b> Concrete is for large grids only and works best on stations. It needs ${MOD_NAME} (mod.io ${MOD_ID}) to load; small grids were left as they were.</p>` : "",
    expiresAt ? `<p><b>Temporary copy: this item is ${EXPIRY_MARK} at ${utc(expiresAt)}.</b> Subscribe and save your own copy of the blueprint in game before then.</p>` : "",
    `<p><i>Disclaimer: automated conversion, use at your own risk. Check conveyors and subgrids before relying on it. Mode: ${stats.mode === "goldens" ? "Golden's mods" : "Vanilla"}.</i></p>`,
  ].filter(Boolean).join("\n");
}

async function call(fetchImpl, url, token, form) {
  const r = await fetchImpl(url, { method: "POST", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, body: form });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`mod.io refused ${url.replace(BASE, "")}: ${r.status} ${body?.error?.message || ""} ${JSON.stringify(body?.error?.errors || {})}`);
  return body;
}

/** original: {name, author, url, tags[], logoUrl}. Returns the new mod's URL.
 *  onCreated(mod) runs as soon as the mod.io item exists, so it can be deleted later even if the file upload fails. */
export async function publish({ xml, thumb, original, requester, stats, token, visible = true, expiresAt, onCreated, fetchImpl = fetch }) {
  const logo = await fetchImpl(original.logoUrl);
  if (!logo.ok) throw new Error(`Couldn't download the original picture (${logo.status})`);
  const f = new FormData();
  f.append("logo", new Blob([await logo.arrayBuffer()]), "logo.png");
  f.append("name", publishName(original, stats));
  f.append("summary", summaryText(original, requester, stats));
  f.append("description", descriptionHtml(original, requester, stats, expiresAt));
  f.append("visible", visible ? "1" : "0");
  for (const t of original.tags || []) f.append("tags[]", t);
  const mod = await call(fetchImpl, `${BASE}/games/${GAME}/mods`, token, f);
  if (onCreated) onCreated(mod);

  const zip = new JSZip();
  zip.file("bp.sbc", xml);
  if (thumb) zip.file("thumb.png", thumb);
  const g = new FormData();
  g.append("filedata", new Blob([await zip.generateAsync({ type: "uint8array" })]), "blueprint.zip");
  g.append("version", "1.0");
  g.append("active", "true");
  await call(fetchImpl, `${BASE}/games/${GAME}/mods/${mod.id}/files`, token, g);
  return mod.profile_url;
}

/** Deletes a published copy. mod.io answers 204; an item that's already gone counts as done.
 *  mod.io refuses a DELETE without "Content-Type: application/x-www-form-urlencoded" (415), even with no body. */
export async function deleteMod({ id, token, fetchImpl = fetch }) {
  const r = await fetchImpl(`${BASE}/games/${GAME}/mods/${id}`, {
    method: "DELETE",
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "",
  });
  if (r.ok || r.status === 404) return true;
  const body = await r.json().catch(() => ({}));
  throw new Error(`mod.io refused to delete ${id}: ${r.status} ${body?.error?.message || ""}`);
}
