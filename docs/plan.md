# Blueprint Optimizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page on the GW site where a player pastes a mod.io blueprint link, previews an optimized copy, and publishes it to mod.io under a bot account with credit to the original creator.

**Architecture:** Pure-JS optimizer library (`optimizer/`) that edits bp.sbc XML; a GitHub Action (`optimize.yml`) that fetches, optimizes, writes a preview JSON, and on a second run publishes to mod.io; a new relay route `/optimize`; a new page `optimizer.html`.

**Tech Stack:** Node 20 ESM, `fast-xml-parser` (round-trip XML), `jszip` (already used), `sharp` for the thumbnail badge, `node:test` for tests. Cloudflare Worker for the relay.

**Spec:** `docs/design.md`

**Repo:** `greg071707/goldens-blueprint-optimizer` (separate from the trade site). Extra task: add a "Blueprint Optimizer" tab to the trade site's `index.html` linking to this site.

## Global Constraints
- mod.io game id **264**, API base `https://g-264.modapi.io/v1`.
- Published name: `"<original name> (Optimized)"`. Description text exactly as the spec's "Description text" section; summary ≤ 250 chars.
- Secrets: read key `MODIO_API_KEY`, write token `MODIO_WRITE_TOKEN` (bot account). Never sent to the browser.
- Anyone can publish; the player's Publish click after a preview is the only gate.
- Only armor, conveyors and platform/slab blocks are ever replaced. Everything else passes through byte-identical.
- Platforms: large grid `LargeBlockStructural_Platform`, small grid `SmallBlockFloorSlab`.
- Mod override order: top of the mod list wins (as `pricing.js`).

## Review Focus
1. A blueprint with many grids (subgrids on rotors/pistons/hinges): every grid optimized, none dropped, `EntityId`/`ParentEntityId` links untouched.
2. Painted/skinned armor: a merged region only merges blocks with the same `ColorMaskHSV` and `SkinSubtypeId`; result keeps them.
3. Conveyor runs of 4, 5, 7: greedy makes 3X blocks plus leftover singles, never overlaps.
4. Armor that isn't a full cube (slopes, corners) is never put into a platform region.
5. Target mass below the all-light minimum or above the all-heavy max: clamp and warn, never error.

---

### Task 0: mod.io publish test (blocks everything else)
**Files:** Create `tools/modio-publish-test.mjs`
- [ ] Script: takes a mod.io blueprint link, downloads it with the read key, re-publishes it unchanged as hidden `"TEST - <name>"` with the write token (`POST /games/264/mods` then `/files`), prints the new URL.
- [ ] Run once by hand through a workflow_dispatch input. Expected: a URL that opens.
- [ ] Owner switches it to public, subscribes on a console account, confirms it loads in the blueprint screen. Then deletes it.
- [ ] If upload is refused: stop, report, revisit the spec.

### Task 1: Blueprint model
**Files:** Create `optimizer/blueprint.mjs`, `test/blueprint.test.mjs`, fixture `test/fixtures/small.sbc`
**Produces:** `parseBlueprint(xml: string) → {doc, grids: Grid[]}`; `serializeBlueprint(doc) → string`; `Grid = {size: "Large"|"Small", blocks: Block[]}`; `Block = {type, subtype, min:[x,y,z], orient:{fwd,up}, color, skin, raw}`.
- [ ] Test: round-trip of fixture is XML-equivalent; block count and subtypes preserved; all grids found.
- [ ] Implement with `fast-xml-parser` preserving attributes and order.
- [ ] Commit.

### Task 2: Block data (sizes + mass)
**Files:** Modify `tools/build-recipes.mjs` (record `size:[x,y,z]` per block into `recipes.json` → new key `sizes`); Create `optimizer/blockdata.mjs`, `optimizer-rules.json`, `test/blockdata.test.mjs`
**Produces:** `blockSize(id) → [x,y,z]`; `blockMass(id) → kg`; `rules` object with `armorPairs` (light↔heavy, incl. brass), `conveyor3x` (single→3X map), `platforms` ({Large, Small}), `combo1x2` (empty until the mod ships).
- [ ] Test: `blockMass("CubeBlock/LargeHeavyBlockArmorBlock")` uses Golden's 115 Steel Plate recipe; `rules.conveyor3x["ConveyorTube"] === "ConveyorTube3X"`.
- [ ] Re-run the "Update mod recipes" workflow to fill `sizes`. Verify platform and slab footprints; if no 5x5 exists, 5x5 areas use the 3x3.
- [ ] Commit.

### Task 3: Armor conversion + target mass
**Files:** Create `optimizer/passes/armor.mjs`, `test/armor.test.mjs`
**Produces:** `convertArmor(grid, "toHeavy"|"toLight") → {changed}`; `massRange(grids) → {min,max,current}`; `fitMass(grids, targetKg) → {changed, achievedKg, warning?}`
- [ ] Tests: all-light → all-heavy count; slopes map to their heavy slopes; target below min clamps with warning; outermost blocks (most exposed faces) change first.
- [ ] Commit.

### Task 4: Platforms
**Files:** Create `optimizer/passes/platforms.mjs`, `test/platforms.test.mjs`
**Produces:** `placePlatforms(grid) → {replaced, added}`
- [ ] Tests: a flat 5x5 light-armor-cube sheet → platform(s); 3x3 → one; mixed colors don't merge; slopes excluded; block under/over the sheet untouched.
- [ ] Commit.

### Task 5: 3-long conveyors
**Files:** Create `optimizer/passes/conveyors.mjs`, `test/conveyors.test.mjs`
**Produces:** `mergeConveyors(grid) → {replaced, added}`
- [ ] Tests: runs of 3/4/5/7 → 1/1+1/1+2/2+1; perpendicular tubes untouched; orientation of 3X matches the run axis and its `Min` is the run start.
- [ ] Commit.

### Task 6: 1x2 combo (Golden's mode)
**Files:** Create `optimizer/passes/combo.mjs`, `test/combo.test.mjs`
**Produces:** `mergeCombo(grid, rules.combo1x2) → {replaced, added}`; no-op when the rule table is empty.
- [ ] Test with a fake rule table. Commit.

### Task 7: Optimize entry point
**Files:** Create `optimizer/index.mjs`, `tools/optimize-request.mjs`, `.github/workflows/optimize.yml`, `test/optimize.test.mjs`
**Produces:** `optimize(xml, {mode, passes, targetKg}) → {xml, stats:{before, after, perPass, warnings}}`
- [ ] Pass order: armor/target mass → platforms → combo → conveyors. Vanilla mode skips combo and Golden's-only rules.
- [ ] `optimize-request.mjs`: fetch, optimize, write `optimize/<id>.json` (stats only); with `publish=true` also upload (Task 8).
- [ ] Commit.

### Task 8: Publish
**Files:** Create `tools/modio-publish.mjs`, `test/publish.test.mjs`
**Produces:** `publish({xml, original, requester, stats}) → url`; `descriptionText(...)`, `summaryText(...)`
- [ ] Test the text against the spec's wording; badge image produced.
- [ ] Commit.

### Task 9: Relay + page
**Files:** Create `relay/worker.js` (own Worker; route `/optimize`, actions `preview` and `publish`); Create `optimizer.html`; link from `index.html`
- [ ] Page: link, player name, Vanilla/Golden's switch, pass toggles, target mass with min/max shown after preview, Preview → stats → Publish → mod.io link + "Subscribe, then find it in your blueprints".
- [ ] End-to-end on the Mcfarlane MK 4. Commit.
