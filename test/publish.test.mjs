// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { descriptionHtml, summaryText, publishName, changeLines, publish } from "../tools/modio-publish.mjs";

const original = { name: "Dune Crawler Mk2", author: "PhantomWolf105", url: "https://mod.io/g/spaceengineers/m/dune-crawler-mk2", tags: ["Blueprint", "Ship", "Large_Grid"], logoUrl: "https://img/logo.png" };
const stats = {
  mode: "vanilla",
  before: { blocks: 1200, pcu: 9000, mass: 500000 },
  after: { blocks: 1000, pcu: 8000, mass: 450000 },
  perPass: { conveyors: { replaced: 312, added: 104 }, armor: { changed: 40 }, platforms: { replaced: 18, added: 2 } },
  warnings: [],
};

test("summary credits the creator and has no links or emails (mod.io rule)", () => {
  const s = summaryText(original, "Greg");
  assert.ok(s.length <= 250);
  assert.match(s, /PhantomWolf105/);
  assert.match(s, /Greg/);
  assert.doesNotMatch(s, /https?:|www\.|@|\.io\b/);
});

test("description credits the original with its link, names the requester, lists changes and has the disclaimer", () => {
  const d = descriptionHtml(original, "Greg", stats);
  assert.match(d, /re-optimized on the Golden's Wasteland Blueprint Optimizer at the request of <b>Greg<\/b>/);
  assert.match(d, /It is not the original/);
  assert.match(d, /href="https:\/\/mod\.io\/g\/spaceengineers\/m\/dune-crawler-mk2"/);
  assert.match(d, /by <b>PhantomWolf105<\/b>/);
  assert.match(d, /All credit for the design goes to them/);
  assert.match(d, /312 conveyors → 104 3-long conveyors/);
  assert.match(d, /Blocks 1,200 → 1,000/);
  assert.match(d, /use at your own risk/i);
  assert.match(d, /Mode: Vanilla/);
});

test("player-supplied text is escaped in the description", () => {
  const d = descriptionHtml({ ...original, name: "<script>x</script>" }, "<img onerror=1>", stats);
  assert.doesNotMatch(d, /<script>|<img/);
});

test("publish name adds (Optimized) and fits mod.io's 50 characters", () => {
  assert.equal(publishName(original), "Dune Crawler Mk2 (Optimized)");
  assert.ok(publishName({ name: "x".repeat(80) }).length <= 50);
  assert.match(publishName({ name: "x".repeat(80) }), /\(Optimized\)$/);
});

test("changeLines lists only passes that changed something", () => {
  assert.deepEqual(changeLines({ perPass: { conveyors: { replaced: 0, added: 0 }, armor: { changed: 3 } }, mode: "vanilla" }), ["3 armor blocks converted (light ↔ heavy)"]);
});

test("publish creates the mod, then uploads a zip holding bp.sbc", async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === original.logoUrl) return new Response(new Uint8Array([1, 2, 3]));
    if (url.endsWith("/games/264/mods")) return Response.json({ id: 42, profile_url: "https://mod.io/g/spaceengineers/m/x" }, { status: 201 });
    if (url.endsWith("/games/264/mods/42/files")) return Response.json({ id: 7 }, { status: 201 });
    throw new Error("unexpected " + url);
  };
  const url = await publish({ xml: "<Definitions/>", original, requester: "Greg", stats, token: "T", fetchImpl });
  assert.equal(url, "https://mod.io/g/spaceengineers/m/x");
  const create = calls.find((c) => c.url.endsWith("/mods"));
  assert.equal(create.init.headers.Authorization, "Bearer T");
  const f = create.init.body;
  assert.equal(f.get("name"), "Dune Crawler Mk2 (Optimized)");
  assert.equal(f.get("visible"), "1");
  assert.deepEqual(f.getAll("tags[]"), ["Blueprint", "Ship", "Large_Grid"]);
  const file = calls.find((c) => c.url.endsWith("/files")).init.body.get("filedata");
  const zip = await JSZip.loadAsync(Buffer.from(await file.arrayBuffer()));
  assert.equal(await zip.file("bp.sbc").async("string"), "<Definitions/>");
});

test("a concrete conversion is listed and carries the large-grid / stations disclaimer", () => {
  const s = { ...stats, mode: "goldens", perPass: { concrete: { variant: "reinforced", changed: 900 } } };
  assert.deepEqual(changeLines(s), ["900 armor blocks → Reinforced Concrete (Golden's Building Blocks Mod)"]);
  const d = descriptionHtml(original, "Greg", s);
  assert.match(d, /Concrete is for large grids only and works best on stations/);
  assert.match(d, /needs Golden's Building Blocks Mod \(mod\.io 6572679\) to load/);
});

test("concrete panels are described as concrete panels, not armor platforms", () => {
  const s = { ...stats, perPass: { platforms: { replaced: 34, added: 2, kind: "concrete" } } };
  assert.deepEqual(changeLines(s), ["34 concrete blocks → 2 Thick concrete panels (5x5 and 3x3)"]);
});

test("a convert-only copy is named, summarised and described as a conversion", () => {
  const s = { ...stats, mode: "goldens", perPass: { convertOld: { changed: 912, blocks: 900, components: 12, byFamily: { br: 800, condensed: 50, basic: 50 }, unknown: [] } } };
  assert.equal(publishName(original, s), "Dune Crawler Mk2 (New Concrete)");
  assert.ok(publishName({ name: "x".repeat(80) }, s).length <= 50);
  assert.match(publishName({ name: "x".repeat(80) }, s), /\(New Concrete\)$/);
  const sum = summaryText(original, "Greg", s);
  assert.ok(sum.length <= 250);
  assert.match(sum, /Converted copy/);
  assert.doesNotMatch(sum, /https?:|www\.|@|\.io\b/);
  assert.deepEqual(changeLines(s), ["900 old concrete blocks converted to Golden's Building Blocks Mod (and 12 concrete stacks in unfinished blocks)"]);
  const d = descriptionHtml(original, "Greg", s);
  assert.match(d, /Converted from the old AQD concrete IDs to Golden's Building Blocks Mod \(mod\.io 6572679\)\. Needs that mod\./);
  assert.match(d, /Converted copy\./);
  assert.match(d, /by <b>PhantomWolf105<\/b>/);
  assert.match(d, /at the request of <b>Greg<\/b>/);
});

test("converting together with other passes is named Optimized, New Concrete", () => {
  const s = { ...stats, perPass: { ...stats.perPass, convertOld: { changed: 5, blocks: 5, components: 0, byFamily: { br: 5, condensed: 0, basic: 0 }, unknown: [] } } };
  assert.equal(publishName(original, s), "Dune Crawler Mk2 (Optimized, New Concrete)");
  assert.match(summaryText(original, "Greg", s), /^Re-optimized copy/);
});

test("aluminum BRASS shapes name GW Modded Blocks & Ores in the description", () => {
  const s = { ...stats, perPass: { brass: { replaced: 25, added: 1, panels: { replaced: 25, added: 1 }, extenders: { replaced: 0, added: 0 }, aluminum: 1 } } };
  assert.match(descriptionHtml(original, "Greg", s), /GW Modded Blocks &amp; Ores \(mod\.io 6582790\)/);
  assert.doesNotMatch(descriptionHtml(original, "Greg", stats), /6582790/);
});
