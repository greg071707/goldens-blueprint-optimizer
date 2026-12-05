# Blueprint Optimizer: design

2026-12-03. Golden's Wasteland (Season 3). Lives in its own repo, `greg071707/goldens-blueprint-optimizer` (owner's decision: kept separate from the trade site). The trade site (`goldens-wasteland-component-trade`) gets a "Blueprint Optimizer" tab linking here. Shared code (`tools/fetch-blueprint.mjs`, `pricing.js`) is copied in; `recipes.json` is fetched from the trade repo at run time.

## Why
Console players (Xbox/PlayStation) can't run in-game scripts in personal worlds, and they can't load blueprint files from disk, so they have no way to cut a build's block count. PC players can. This page gives console players the same thing: paste a mod.io blueprint link, get back a lighter-on-blocks version they can subscribe to on mod.io and load in game.

## Goals
- Paste a mod.io blueprint link → get an optimized copy published on mod.io → subscribe → it shows up in the in-game blueprint browser.
- Each optimization is its own toggle. A master switch chooses **Vanilla** methods or **Golden's mods** methods.
- Show before/after numbers (blocks, PCU, mass, components) before the player commits.
- Every published copy carries a disclaimer and credits the original creator with a link to the original build.

## Non-goals
- Steam Workshop links (mod.io only for v1; the fetch code already has a Steam path, left off).
- Optimizing grids already in the world (no Torch plugin).
- Changing functional blocks (thrusters, weapons, PBs, etc.); only armor, conveyors and platforms are touched.

## Anti-goals (fails even if it "works")
- A build that loads but is broken: a conveyor line that no longer connects, holes in the hull, subgrids detached, block orientation wrong.
- Publishing someone's build without credit, or in a way that looks like the bot made it.
- Leaking secrets (mod.io write token, GitHub token) to the browser.

## Approaches considered
- **A. Player signs into mod.io on the site, upload goes to their own account.** Player owns the copy, no clutter. Needs mod.io email-code login and unverified permission for third-party uploads.
- **B. Bot account publishes (chosen by the owner).** Same pipeline as the price bot: website → Cloudflare relay → GitHub Action → mod.io. Players need no login. Copies all live on one "optimizer" account.
- **C. In-game Torch command.** No mod.io, but editing live grids is risky and hard to undo.

**Picked: B**, by the owner.

## How it works
1. **Site page** (`optimizer.html`, same style as `index.html`): link box, Vanilla/Golden's switch, toggles, optional target mass, player name. Button **Preview**.
2. **Relay** (own Cloudflare Worker for this repo, route `/optimize`): validates, rate-limits, dispatches workflow `optimize.yml` with the inputs and a request id. Same pattern as `/price`.
3. **Action `optimize.yml`**:
   - `fetchBlueprint(link)` (existing) → bp.sbc XML, plus the mod.io mod object (name, creator, profile URL, logo).
   - Run the enabled passes (below) on every grid, including subgrids.
   - Write a result JSON (before/after stats, per-pass counts, warnings) to `optimize/<id>.json`; the page polls it (like `quotes/`).
   - Preview only at this step. When the player clicks **Publish** on the page, the relay dispatches a second run with `publish=true` that uploads (below). Two steps so nothing is published that the player didn't approve.
4. **Publish to mod.io** with the bot account's OAuth token (write scope, repo secret `MODIO_WRITE_TOKEN`):
   - `POST /games/264/mods`: name `"<original name> (Optimized)"`, logo = original picture with an "OPTIMIZED" corner badge, tags copied from the original (must include the blueprint tag), visibility public (console players can only subscribe to public items).
   - `POST /games/264/mods/{id}/files`: zip with `bp.sbc` + `thumb.png`, same layout as the original download.
   - Summary and description text below. Returns the mod.io URL; the page shows it with "Subscribe on mod.io, then find it in your blueprints".
5. **Discord**: optional one-line post in a channel (decided later), not required.

## Description text (published with every copy)
> **Re-optimized copy.** This blueprint was re-optimized on the Golden's Wasteland Blueprint Optimizer at the request of **<requesting player>**. It is not the original.
> **Original build:** "<original name>" by **<original creator>**: <original mod.io link>. All credit for the design goes to them.
> Changes: <list of passes with counts, e.g. "312 conveyors → 104 3-long conveyors; light→heavy armor (all)">. Blocks <before> → <after>, PCU <before> → <after>, mass <before> → <after>.
> Disclaimer: automated conversion, use at your own risk. Check conveyors and subgrids before relying on it. Mode: <Vanilla | Golden's mods>.

Summary (mod.io's short field, ≤250 chars, **no URLs or emails allowed**): first sentence + original creator's name. The link is in the description.

## Optimization passes
All passes work on the grid's block list from bp.sbc (`SubtypeName`, `Min`, `BlockOrientation`, colour, skin). Each pass only replaces blocks it fully understands; anything else is left as is and counted in "skipped".

| Pass | Vanilla | Golden's mods |
|---|---|---|
| **3-long conveyors**: 3 straight, in-line, same-type conveyor tubes/ducts → one 3X block. Applies to `ConveyorTube`, `ConveyorTubeSmall`, `ConveyorTubeDuct`, `ConveyorTubeDuctSmall`, `LargeBlockConveyorPipeSeamless`, `…Flange`, `…End` (their 3X variants exist in vanilla). Runs greedily along each straight line. | yes | yes |
| **1x2 combo block**: pairs of adjacent blocks the mod block can represent → one mod block. | off | yes |
| **Platforms**: solid 3x3 and 5x5 areas (one block thick) of light armor cubes → platform blocks. Large grid: vanilla platform blocks (`LargeBlockStructural_Platform`; owner confirmed). Small grid: the 3x3 floor slab (`SmallBlockFloorSlab`; owner confirmed). Real footprints are read from the game data; biggest fit first. If no 5x5 version exists for a grid size, 5x5 areas are filled with the 3x3 block where it fits (builder's call). | yes | yes |
| **Armor conversion**: every light armor block → heavy equivalent, or heavy → light, by name mapping (`…Light`↔`…Heavy`, `LargeBlockArmorBlock`↔`LargeHeavyBlockArmorBlock`, etc.). In Golden's mode includes the brass light/heavy (large now, small grid once the mod update ships). | yes | yes |
| **Target mass**: player enters a mass (kg or t). The page shows the min (all light) and max (all heavy) possible; the tool converts armor light↔heavy, outermost layer first, until it is as close as possible to the target without passing it. Overrides the armor-conversion toggle when set. | yes | yes |

Mass per block = sum of its components' mass from `recipes.json` (Golden's override order: top of the mod list wins, as the price bot already does).

Pass order: armor conversion / target mass → platforms → 1x2 combo → conveyors. (Converting first so platforms/combos are picked with the final armor type.)

## Mod data
- Block IDs, recipes and names come from the existing `recipes.json`. Block **sizes** and **mount/conveyor ports** aren't in it; `tools/build-recipes.mjs` gets a small extension to also record `Size` for each block, so the tool knows a platform is 3x3 or 5x5.
- A config file `optimizer-rules.json` holds the swap tables (which subtypes are light/heavy pairs, the 3X pairs, platform IDs, the 1x2 block's ID and which block pairs it can replace). New Golden's blocks (1x2 combo, small-grid brass) are added there when the mod update ships, with no code change.

## Constraints
- Space Engineers bp.sbc XML only. Uploads that only have `bp.sbcB5` fail with the same message the price bot uses.
- The mod.io API key in use is read-only; publishing needs a separate OAuth token with write access from the bot account. Secret only in GitHub (this repo's own secrets: `MODIO_API_KEY` = bot account's read key, `MODIO_WRITE_TOKEN` = bot email-sign-in token).
- GitHub Actions run time per request (~1–2 min) is fine; same as the price bot.
- Rate limit through the existing relay.
- **Anyone can publish** (owner's decision): no admin approval step. The preview → Publish click by the requesting player is the only gate.
- **Bot account:** mod.io account GoldensWasteland. Its email-sign-in token (see Results) is the only thing that can publish; it goes in this repo's secrets as `MODIO_WRITE_TOKEN`.

## Left to the builder
- Exact UI layout (follow `index.html`).
- How the preview page polls (follow the quotes pattern).
- Badge style on the thumbnail.
- Test fixtures: use a few real public blueprints from mod.io (e.g. the Mcfarlane MK 4 already used for price testing).

## First step (before the rest is built)
A throwaway test: with the bot account's write token, publish one small blueprint to mod.io via the API and confirm a console account can subscribe and load it. If mod.io rejects API uploads for Space Engineers, stop and revisit.

### Results (2026-12-03 evening)
- Bot account: **GoldensWasteland** (mod.io user id 69208188). API Access Terms accepted; API key issued.
- **Personal access tokens can't create mods.** Both a "User actions" token and an "All my mods + User actions, read+write" token got `403 error_ref 11139` on `POST /games/264/mods`. Reading works.
- **Email sign-in token works.** `POST /oauth/emailrequest` (bot API key + bot email) → 5-digit code → `POST /oauth/emailexchange` gives a user token that **can create mods**. It expires after about 3 months (this one: 2027-03-03), so it has to be renewed the same way. `MODIO_WRITE_TOKEN` = this token.
- `POST /games/264/mods` succeeded: hidden test listing id 6570612, https://mod.io/g/spaceengineers/m/test-pws-the-mcfarlane-mk-4 (no file attached).
- **The summary field may not contain URLs or emails** (422). The original link goes in the description only.
- **mod.io rejects a file identical to one already on another item** ("A file cannot be uploaded to multiple Items"). Optimized builds are always different files, so this only matters for testing; an unchanged copy can't be published.
- Still to test: attach a real optimized file and confirm a console account can subscribe and load it.

## Update 2026-12-05: own-account publishing and delete timer (owner's request)
- Players can publish to **their own mod.io account** instead of the bot. Sign-in is mod.io's email code (`/oauth/emailrequest` + `/oauth/emailexchange` with the bot's API key, through the relay). "Sign in with mod.io" OAuth needs a game the studio owns, so it isn't available here. The relay seals the player's token with `TOKEN_KEY` before returning it; the page keeps only the sealed text in sessionStorage, and the workflow input carries only the sealed text.
- **Private sharing limit:** mod.io refuses subscriptions to hidden items (error 15001), even for the owner, so a hidden copy can't be loaded in game until it's made public.
- **Delete timer** (owner: "adjustable from 1 hr to infinite"): 1h default, 3h, 1 day, 1 week, never. Bot copies: `sweep.yml` deletes by the time written in the description. Own-account copies: the publishing run waits and deletes (sign-in never stored), so max 3h or never.
- Untested: whether a subscribed blueprint stays in the game after its mod.io item is deleted. The page tells players to save their own copy in game.
