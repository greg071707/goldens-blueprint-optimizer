# Golden's Wasteland Blueprint Optimizer

Paste a mod.io Space Engineers blueprint link, pick what to optimize (3-long conveyors, platforms, armor conversion, target weight, Golden's 1x2 combo block), preview the before/after, and publish an optimized copy to mod.io so console players can subscribe and load it.

Every published copy credits the original creator, links the original build, names the player who requested it, and carries a disclaimer.

- Design: [docs/design.md](docs/design.md)
- Build plan: [docs/plan.md](docs/plan.md)
- Companion site: [Component Trade](https://greg071707.github.io/goldens-wasteland-component-trade/)

Secrets (Settings → Secrets and variables → Actions): `MODIO_API_KEY` (bot account read key), `MODIO_WRITE_TOKEN` (bot account email-sign-in token, renew before it expires), `TOKEN_KEY` (only for "My own mod.io account"; same value as the relay's `TOKEN_KEY`).

## Where copies go and how long they last
- **Golden's Wasteland account** (default): public on the bot account.
- **My own mod.io account**: the player signs in with a mod.io email code. The relay seals their token (AES-GCM, `TOKEN_KEY`) before it reaches the page; only the relay and the Action can open it, and it's never stored. They can tick "Keep it hidden", but mod.io won't let anyone subscribe to a hidden item, so they must make it public to load it. Shown only when the relay has `MODIO_API_KEY` and `TOKEN_KEY` set (see `relay/worker.js`).
- **Delete timer**: 1 hour (default), 3 hours, 1 day, 1 week or never. Bot copies are deleted by the "Delete expired copies" workflow (every 15 min) using the time written in the copy's description. Own-account copies are deleted by the publishing run itself, so they're limited to 3 hours or never.

## Ownership

Property of Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. No copying, re-uploading, changing for release or selling without written permission. See [LICENSE.txt](LICENSE.txt), which also lists the parts made by other people.
