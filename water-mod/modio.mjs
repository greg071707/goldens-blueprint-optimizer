// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// The planet mod and the Ballast Tank mod on mod.io. What to do is in request.json: see the workflow.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { inflateRawSync } from "node:zlib";

const here = path.dirname(new URL(import.meta.url).pathname);
const base = process.env.MODIO_API_BASE, temp = process.env.RUNNER_TEMP;
const auth = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const req = JSON.parse(fs.readFileSync(path.join(here, "request.json"), "utf8"));
const result = { mode: req.mode, at: new Date().toISOString(), log: [] };
const say = (s) => { result.log.push(s); console.log(s); };
const need = (ok, what) => { if (!ok) throw new Error(what); };
const hash = (kind, b) => createHash(kind).update(b).digest("hex");

/** Asks again when a connection breaks, but only where asking twice does no harm. */
async function get(url, headers) {
  for (let n = 1; ; n++) {
    try { return await fetch(url, { headers }); } catch (e) { if (n === 4) throw new Error(`${url.split("?")[0]}: ${e.cause?.code || e.message}`); await new Promise((r) => setTimeout(r, n * 2000)); }
  }
}

async function call(method, url, body, extra = {}) {
  const r = method === "GET" ? await get(base + url, { ...auth, ...extra }) : await fetch(base + url, { method, headers: { ...auth, ...extra }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(j.error || j).slice(0, 500)}`);
  return j;
}

/** The files of a zip: name -> its checksum and a way to read it. */
function list(zip) {
  let end = zip.length - 22;
  while (zip.readUInt32LE(end) !== 0x06054b50) end--;
  const out = new Map();
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const [how, crc, size, full, name, extra, note, head] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 16), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24),
      zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const key = zip.toString("utf8", at + 46, at + 46 + name).replaceAll("\\", "/");
    if (!key.endsWith("/")) out.set(key, { crc, full, read: () => {
      const from = head + 30 + zip.readUInt16LE(head + 26) + zip.readUInt16LE(head + 28), raw = zip.subarray(from, from + size);
      return how === 8 ? inflateRawSync(raw) : raw;
    } });
    at += 46 + name + extra + note;
  }
  return out;
}

/** Every block, component, variant group and so on that a mod defines: type/subtype. */
function definitions(files) {
  const out = new Set();
  for (const [name, f] of files) {
    if (!/^data\/.*\.sbc$/i.test(name)) continue;
    for (const m of f.read().toString("utf8").matchAll(/<Id>\s*<TypeId>([^<]*)<\/TypeId>\s*<SubtypeId>([^<]*)<\/SubtypeId>\s*<\/Id>|<Id Type="([^"]*)" Subtype="([^"]*)"/g)) {
      out.add(((m[1] ?? m[3]).trim() + "/" + (m[2] ?? m[4]).trim()).replace("MyObjectBuilder_", ""));
    }
  }
  return out;
}

async function live(what, me) {
  const m = await call("GET", `/games/264/mods/${what.id}`), f = m.modfile;
  need(m.submitted_by?.id === me.id, `${m.name} does not belong to ${me.username}`);
  const files = await call("GET", `/games/264/mods/${what.id}/files?_sort=-date_added&_limit=5`);
  result[what.key] = { name: m.name, page: m.profile_url, summary: m.summary, description: m.description, tags: (m.tags || []).map((t) => t.name), images: (m.media?.images || []).map((i) => i.filename),
    file: { id: f.id, version: f.version, name: f.filename, bytes: f.filesize, md5: f.filehash?.md5, added: new Date(f.date_added * 1000).toISOString() },
    earlier: files.data.map((x) => `${x.id} ${x.version} ${x.filename} ${new Date(x.date_added * 1000).toISOString()}`) };
  say(`${m.name}: live is ${f.version}, ${f.filename}, ${f.filesize} bytes, added ${new Date(f.date_added * 1000).toISOString()}`);
  const r = await get(f.download.binary_url, { Authorization: auth.Authorization });
  need(r.ok, `download of ${f.filename}: ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer());
  need(hash("md5", zip) === f.filehash.md5, `${f.filename} came down damaged`);
  need(what.expects || req.mode === "check", "request.json does not say which live file the new one is made from");
  need(!what.expects || f.id === what.expects, `someone put a new file there: ${f.id} ${f.version} ${f.filename} instead of ${what.expects}. Look at it first`);
  return zip;
}

/** What somebody changed between two files of a mod: request.json { "compare": { "id": mod, "files": [older, newer] } } */
async function compare({ id, files }) {
  const pair = [];
  for (const n of files) {
    const f = await call("GET", `/games/264/mods/${id}/files/${n}`), r = await get(f.download.binary_url, { Authorization: auth.Authorization });
    need(r.ok, `download of file ${n}: ${r.status}`);
    pair.push(list(Buffer.from(await r.arrayBuffer())));
    say(`file ${n}: ${f.version}, ${f.filename}, changelog: ${f.changelog || "none"}`);
  }
  const [a, b] = pair, out = { gone: [...a.keys()].filter((n) => !b.has(n)), added: [...b.keys()].filter((n) => !a.has(n)), changed: [], lines: {} };
  for (const [n, f] of b) if (a.has(n) && a.get(n).crc !== f.crc) {
    out.changed.push(`${n} ${a.get(n).full} -> ${f.full}`);
    if (!/\.(sbc|mod|xml)$/i.test(n)) continue;
    const [was, now] = [a, b].map((z) => z.get(n).read().toString("utf8").replaceAll("\r", "").split("\n").map((l) => l.trim()));
    out.lines[n] = { gone: was.filter((l) => l && !now.includes(l)).slice(0, 80), added: now.filter((l) => l && !was.includes(l)).slice(0, 80) };
  }
  result.compare = out;
  say(`compared: ${out.gone.length} gone, ${out.added.length} added, ${out.changed.length} changed`);
}

async function planet(me) {
  const old = await live({ ...req.planet, key: "planet" }, me), src = path.join(temp, "live-planet.zip"), out = path.join(temp, req.planet.name);
  fs.writeFileSync(src, old);
  const built = await promisify(execFile)("python3", ["-I", path.join(temp, "tools/gwwater-pc/sea/build_planet.py"), src, path.join(temp, "files/sea"), out, req.planet.version]);
  say(built.stdout.trim().replaceAll(temp + "/", ""));
  const zip = fs.readFileSync(out), a = list(old), b = list(zip);
  const gone = [...a.keys()].filter((n) => !b.has(n)), more = [...b.keys()].filter((n) => !a.has(n)), other = [...b].filter(([n, f]) => a.has(n) && a.get(n).crc !== f.crc).map(([n]) => n);
  say(`planet: gone ${gone.join(", ") || "nothing"}; new ${more.join(", ") || "nothing"}; changed ${other.join(", ")}`);
  const sbc = "Data/GW_PlanetGeneratorDefinitions.sbc", line = (z) => z.get(sbc).read().toString("utf8").replaceAll("\r", "").split("\n"), was = line(a), now = line(b);
  result.planet.definitionLines = `${was.length} before, ${now.length} now, ${was.filter((l) => !now.includes(l)).length} of the old ones gone`;
  // the same content in a stable order and with a fixed date gives the same bytes on every run
  result.planet.content = hash("sha256", [...b].sort(([x], [y]) => (x < y ? -1 : 1)).map(([n, f]) => `${n} ${f.crc} ${f.full}`).join("\n"));
  need(b.has("COPYRIGHT.txt"), "the new planet has no COPYRIGHT.txt at its root");
  say(`planet: ${b.size} files, content ${result.planet.content}`);
  return zip;
}

/** The live planet without its pictures, for the test server and the tools: the workflow puts it on the branch live-planet-data. */
async function data(me) {
  const files = list(await live({ ...req.planet, key: "planet" }, me)), to = path.join(temp, "planet-data");
  let n = 0;
  for (const [name, f] of files) {
    if (/^textures\//i.test(name) || name.split("/").includes("..")) continue;
    const p = path.join(to, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, f.read());
    n++;
  }
  say(`${n} of ${files.size} files of the live planet saved, without its pictures`);
}

async function ballast(me) {
  const old = await live({ ...req.ballast, key: "ballast" }, me), dir = path.join(temp, "files/mod");
  const zip = Buffer.concat(fs.readdirSync(dir).filter((n) => n.includes(".zip.part")).sort().map((n) => fs.readFileSync(path.join(dir, n))));
  need(hash("sha256", zip) === req.ballast.sha256, "the Ballast Tank zip is not the one that was tested");
  const a = list(old), b = list(zip), was = definitions(a), now = definitions(b), lost = [...was].filter((d) => !now.has(d));
  need(!lost.length, "blocks that are live today are missing in the new file: " + lost.join(", "));
  need(b.has("COPYRIGHT.txt"), "the new Ballast Tank mod has no COPYRIGHT.txt at its root");
  say(`Ballast Tank mod: ${a.size} files before, ${b.size} now; all ${was.size} definitions that are live today are still in it, ${now.size - was.size} are new`);
  result.ballast.content = hash("sha256", zip);
  return zip;
}

/** What all mods of the server weigh with the new files among them. Consoles take 3 GB at most. */
async function sizes(ids, fresh) {
  const limit = 3 * 1024 ** 3, rows = [];
  for (const id of ids) {
    const m = await call("GET", `/games/264/mods/${id}`), f = m.modfile, zip = fresh[id];
    rows.push({ id, name: m.name, version: zip ? "new" : f.version, download: zip ? zip.length : f.filesize, unpacked: zip ? [...list(zip).values()].reduce((sum, x) => sum + x.full, 0) : f.filesize_uncompressed, before: [f.filesize, f.filesize_uncompressed] });
  }
  const sum = (of) => rows.reduce((all, r) => all + of(r), 0), mb = (n) => Math.round(n / 1e6) + " MB";
  result.sizes = rows;
  say(`all ${rows.length} mods of the server: download ${mb(sum((r) => r.before[0]))} before, ${mb(sum((r) => r.download))} now; unpacked ${mb(sum((r) => r.before[1]))} before, ${mb(sum((r) => r.unpacked))} now; limit ${mb(limit)}`);
  need(sum((r) => r.download) < limit, "the mods are over the 3 GB that consoles take");
}

/** Our page text, plus every line about who owns the mod that stands on the live page and not in our text. */
function withOwner(ours, live) {
  const plain = (h) => h.replace(/<[^>]*>|&[#\w]+;/g, " ").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
  const lines = [...(live || "").matchAll(/<p[^>]*>(?:(?!<\/p>)[^])*?(?:©|&copy;|copyright|property of|all rights reserved)[^]*?<\/p>/gi)].map((m) => m[0]);
  return ours + lines.filter((l) => !plain(ours).includes(plain(l))).map((l) => `\n${l}`).join("");
}

async function upload(what, key, zip) {
  const before = await call("GET", `/games/264/mods/${what.id}`);
  need(before.modfile.id === what.expects, `${key}: the live file changed in the last minute`);
  const f = new FormData();
  f.append("filedata", new Blob([zip]), what.name);
  f.append("version", what.version);
  f.append("changelog", what.changelog);
  f.append("active", "true");
  f.append("filehash", hash("md5", zip));
  const j = await call("POST", `/games/264/mods/${what.id}/files`, f);
  say(`${key}: uploaded ${j.filename} ${j.version}, file ${j.id}, ${j.filesize} bytes`);
  const text = new URLSearchParams();
  if (what.summary) text.set("summary", what.summary);
  if (what.description) text.set("description", withOwner(fs.readFileSync(path.join(here, what.description), "utf8"), before.description));
  if ([...text].length) await call("PUT", `/games/264/mods/${what.id}`, text, { "Content-Type": "application/x-www-form-urlencoded" }).then(() => say(`${key}: page text updated`));
  if (what.images?.length) {
    const g = new FormData();
    what.images.forEach((n, i) => g.append(`image${i + 1}`, new Blob([fs.readFileSync(path.join(here, n))]), path.basename(n)));
    await call("POST", `/games/264/mods/${what.id}/media`, g).then(() => say(`${key}: ${what.images.length} picture(s) added`));
  }
  const m = await call("GET", `/games/264/mods/${what.id}`);
  result[key].now = { id: m.modfile.id, version: m.modfile.version, name: m.modfile.filename, bytes: m.modfile.filesize, virusStatus: m.modfile.virus_status, virusPositive: m.modfile.virus_positive };
  say(`${key}: live is now ${m.modfile.version}, file ${m.modfile.id}`);
}

/** Which file each kind of machine gets: as the page lists it, and as the answer to a machine that asks. */
async function machines(what) {
  const m = await call("GET", `/games/264/mods/${what.id}`), files = await call("GET", `/games/264/mods/${what.id}/files?_sort=-date_added&_limit=3`), asked = [];
  say(`${m.name}: live file per machine: ${(m.platforms || []).map((p) => `${p.platform} ${p.modfile_live}`).join(", ") || "none listed"}`);
  for (const f of files.data) say(`  file ${f.id} ${f.version}: ${(f.platforms || []).map((p) => `${p.platform} ${["waiting", "approved", "refused"][p.status] ?? p.status}`).join(", ") || "no machine named"}`);
  for (const machine of ["Windows", "XboxOne", "XboxSeriesX", "PS5"]) {
    const x = await call("GET", `/games/264/mods/${what.id}`, undefined, { "X-Modio-Platform": machine }).catch((e) => ({ failed: e.message.slice(0, 160) }));
    asked.push(`${machine} ${x.failed ?? (x.modfile?.id ? `${x.modfile.version} (${x.modfile.id})` : "no file")}`);
  }
  say(`  asked as: ${asked.join(", ")}`);
}

/** After a release: which files are live, what the virus scan says and whether they come down whole. */
async function status() {
  const game = await call("GET", "/games/264");
  say(`the game's machines: ${(game.platforms || []).map((p) => `${p.platform}${p.moderated ? " (files need a yes)" : ""}${p.locked ? " (locked)" : ""}`).join(", ") || "none listed"}`);
  const both = [req.planet, req.ballast].filter(Boolean);
  for (const what of both) await machines(what);
  for (const what of both) {
    const m = await call("GET", `/games/264/mods/${what.id}`), f = m.modfile, scan = ["not scanned yet", "done", "running", "too large", "file not found", "error"][f.virus_status] ?? f.virus_status;
    const r = await get(f.download.binary_url, { Authorization: auth.Authorization }), zip = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    // the server and the players come without our sign-in
    const open = await get(f.download.binary_url), got = open.ok ? Buffer.from(await open.arrayBuffer()) : null, files = await call("GET", `/games/264/mods/${what.id}/files?_sort=-date_added&_limit=4`);
    say(`without a sign-in: ${open.status}${got ? `, ${got.length} bytes, ${hash("md5", got) === f.filehash.md5 ? "whole" : "DAMAGED"}` : ""}; scans of the newest files: ${files.data.map((x) => `${x.version} ${["not yet", "done", "running", "too large", "not found", "error"][x.virus_status] ?? x.virus_status}`).join(", ")}`);
    say(`${m.name}: live is ${f.version}, file ${f.id}, scan ${scan}${f.virus_positive ? ", FOUND SOMETHING" : ""}, download ${r.status}${zip ? `, ${zip.length} bytes, ${hash("md5", zip) === f.filehash.md5 ? "whole" : "DAMAGED"}, metadata ${/<ModVersion>([^<]*)/.exec(list(zip).get("metadata.mod").read().toString("utf8"))?.[1]}` : ""}`);
  }
}

try {
  need(["check", "release", "status", "data"].includes(req.mode), "mode must be check, release, status or data");
  const me = await call("GET", "/me");
  say(`signed in as ${me.username}`);
  if (req.mode === "status") {
    await status();
    fs.writeFileSync(path.join(here, "status.json"), JSON.stringify(result, null, 1) + "\n");
    process.exit(0);
  }
  if (req.mode === "data") {
    await data(me);
    fs.writeFileSync(path.join(here, "status.json"), JSON.stringify(result, null, 1) + "\n");
    process.exit(0);
  }
  if (req.compare) await compare(req.compare);
  // a request without "ballast" leaves the Ballast Tank mod alone, one without "planet" the planet
  const p = req.planet ? await planet(me) : null, b = req.ballast ? await ballast(me) : null;
  need(p || b, "request.json names no mod");
  say("ready: " + [p && `${req.planet.name} ${p.length} bytes`, b && `${req.ballast.name} ${b.length} bytes`].filter(Boolean).join(", "));
  if (req.serverMods) await sizes(req.serverMods, { ...(p && { [req.planet.id]: p }), ...(b && { [req.ballast.id]: b }) });
  if (req.mode === "release") {
    need(!p || result.planet.content === req.planet.content, "the new planet is not the one that was checked");
    if (b) await upload(req.ballast, "ballast", b);
    if (p) await upload(req.planet, "planet", p);
  } else say("check only: nothing was changed on mod.io");
} catch (e) {
  say("FAILED: " + e.message);
  process.exitCode = 1;
}
fs.writeFileSync(path.join(here, "result.json"), JSON.stringify(result, null, 1) + "\n");
