// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Downloads a Space Engineers blueprint from a mod.io or Steam Workshop link and returns its bp.sbc XML.
// mod.io is the main source (needs MODIO_API_KEY). Steam is optional: it tries Steam's public file link,
// then SteamCMD if a logged-in SteamCMD is set up (STEAMCMD + STEAM_USERNAME).
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
const require = createRequire(import.meta.url);
const GWP = require("../pricing.cjs");

const SE_APP = "244850";
const UA = { "User-Agent": "goldens-wasteland-price-bot/1.0" };

export class BotError extends Error {} // message is safe to show to players

async function getJSON(url) {
  const r = await fetch(url, { headers: { ...UA, Accept: "application/json" } });
  if (r.status === 401 || r.status === 403) throw new BotError("mod.io refused the API key. Check the MODIO_API_KEY secret and MODIO_API_BASE variable.");
  if (!r.ok) throw new Error(`${r.status} from ${url.replace(/api_key=[^&]+/, "api_key=***")}`);
  return r.json();
}
async function getBuffer(url) {
  const r = await fetch(url, { headers: UA, redirect: "follow" });
  if (!r.ok) throw new Error(`Download failed (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

// Pull bp.sbc out of a zip (.sbb / .sbm / mod.io file) or accept raw XML.
export async function extractBlueprint(buf) {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const zip = await JSZip.loadAsync(buf);
    const files = Object.values(zip.files).filter((f) => !f.dir);
    const pick =
      files.find((f) => /(^|\/)bp\.sbc$/i.test(f.name)) ||
      files.find((f) => /\.sbc$/i.test(f.name) && !/B5$/i.test(f.name));
    if (pick) return pick.async("string");
    const nested = files.find((f) => /\.(sbb|zip)$/i.test(f.name));
    if (nested) return extractBlueprint(await nested.async("nodebuffer"));
    if (files.some((f) => /\.sbcB5$/i.test(f.name)))
      throw new BotError("This upload only has bp.sbcB5 (the game's binary cache), not bp.sbc. The author needs to re-upload it, or the admin prices it by hand.");
    throw new BotError("No blueprint file (bp.sbc) inside that download.");
  }
  const text = buf.toString("utf8").replace(/^﻿/, "");
  if (text.trimStart().startsWith("<")) return text;
  throw new BotError("The download wasn't a blueprint.");
}

function findBlueprintIn(dir) {
  const stack = [dir];
  const found = [];
  while (stack.length) {
    const d = stack.pop();
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (/^bp\.sbc$/i.test(e.name) || /\.(sbb|zip)$/i.test(e.name)) found.push(p);
    }
  }
  return found.sort((a, b) => (/bp\.sbc$/i.test(b) ? 1 : 0) - (/bp\.sbc$/i.test(a) ? 1 : 0))[0];
}

// ---------- mod.io ----------
const gameIdCache = {};
export function modioBase() {
  return (process.env.MODIO_API_BASE || "https://api.mod.io/v1").replace(/\/+$/, "");
}
export async function modioGameId(nameId, key) {
  if (gameIdCache[nameId]) return gameIdCache[nameId];
  const j = await getJSON(`${modioBase()}/games?api_key=${encodeURIComponent(key)}&name_id=${encodeURIComponent(nameId)}`);
  const g = j.data && j.data[0];
  if (!g) throw new BotError(`mod.io has no game called "${nameId}".`);
  return (gameIdCache[nameId] = g.id);
}
export async function modioDownloadMod(gameId, mod, key) {
  const file = mod.modfile;
  if (!file || !file.download || !file.download.binary_url) throw new BotError(`"${mod.name}" has no downloadable file on mod.io.`);
  let url = file.download.binary_url;
  if (!/api_key=/.test(url)) url += (url.includes("?") ? "&" : "?") + "api_key=" + encodeURIComponent(key);
  return getBuffer(url);
}
async function fromModio(link) {
  const key = process.env.MODIO_API_KEY;
  if (!key) throw new BotError("The bot isn't set up for mod.io yet (missing MODIO_API_KEY).");
  const gid = await modioGameId(link.game, key);
  const j = await getJSON(`${modioBase()}/games/${gid}/mods?api_key=${encodeURIComponent(key)}&name_id=${encodeURIComponent(link.slug)}`);
  const mod = j.data && j.data[0];
  if (!mod) throw new BotError("Couldn't find that blueprint on mod.io. It's probably set to private or hidden, or mod.io hasn't approved it yet. Set it to Public on mod.io, then send the request again.");
  const xml = await extractBlueprint(await modioDownloadMod(gid, mod, key));
  const logo = mod.logo || {};
  const image = logo.thumb_640x360 || logo.thumb_1280x720 || logo.original || "";
  return { xml, title: mod.name, source: "mod.io", url: mod.profile_url || "", image, author: mod.submitted_by?.username || "", tags: (mod.tags || []).map((t) => t.name), logoOriginal: logo.original || image };
}

// ---------- Steam (optional fallback) ----------
async function steamDetails(id) {
  const body = new URLSearchParams({ itemcount: "1", "publishedfileids[0]": id });
  const r = await fetch("https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/", { method: "POST", body, headers: UA });
  if (!r.ok) throw new Error(`Steam API ${r.status}`);
  const d = (await r.json()).response?.publishedfiledetails?.[0];
  if (!d || d.result !== 1) throw new BotError("That Workshop item doesn't exist or isn't public.");
  if (String(d.consumer_app_id) !== SE_APP) throw new BotError("That Workshop item isn't for Space Engineers.");
  return d;
}
function steamcmdDownload(id) {
  const cmd = process.env.STEAMCMD, user = process.env.STEAM_USERNAME;
  if (!cmd || !user) return null;
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || "/tmp", "ws-"));
  const res = spawnSync(cmd, ["+force_install_dir", dir, "+login", user, "+workshop_download_item", SE_APP, id, "+quit"], { encoding: "utf8", timeout: 8 * 60 * 1000 });
  const out = (res.stdout || "") + (res.stderr || "");
  const itemDir = path.join(dir, "steamapps", "workshop", "content", SE_APP, id);
  if (!fs.existsSync(itemDir)) {
    console.error(out.split("\n").slice(-15).join("\n"));
    if (/Login Failure|Invalid Password|Two-factor|Steam Guard/i.test(out)) throw new BotError("The bot's Steam login has expired. The admin needs to refresh STEAM_CONFIG_VDF.");
    return null;
  }
  return findBlueprintIn(itemDir);
}
async function fromSteam(link) {
  const d = await steamDetails(link.id);
  if (d.file_url) {
    try { return { xml: await extractBlueprint(await getBuffer(d.file_url)), title: d.title, source: "Steam", url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${link.id}`, image: d.preview_url || "" }; }
    catch (e) { if (e instanceof BotError) throw e; console.error("Public file link failed:", e.message); }
  }
  const p = steamcmdDownload(link.id);
  if (!p) throw new BotError("Steam won't hand this one over without a logged-in game account, and the bot's Steam login isn't set up. Post a mod.io link instead, or the admin will price it by hand.");
  const buf = fs.readFileSync(p);
  return { xml: await extractBlueprint(buf), title: d.title, source: "Steam", url: `https://steamcommunity.com/sharedfiles/filedetails/?id=${link.id}`, image: d.preview_url || "" };
}

export async function fetchBlueprint(rawLink) {
  const link = GWP.parseLink(rawLink);
  if (!link) throw new BotError("That isn't a mod.io or Steam Workshop link. It should look like https://mod.io/g/spaceengineers/m/your-blueprint");
  return link.kind === "modio" ? fromModio(link) : fromSteam(link);
}

// CLI: node tools/fetch-blueprint.mjs <link> [out.sbc]
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [link, out] = process.argv.slice(2);
  fetchBlueprint(link).then((r) => {
    if (out) fs.writeFileSync(out, r.xml);
    console.log(`${r.title} (${r.source}) ${r.xml.length} bytes`);
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
