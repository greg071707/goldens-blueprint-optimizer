// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved.
// Sets one of our own mod.io collections to exactly the listed mods. Its name, text and picture stay.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE, H = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const { collection, mods } = JSON.parse(fs.readFileSync("visibility/request.json", "utf8"));
const url = `${BASE}/games/264/collections/${collection}`;
const get = async (u) => { const r = await fetch(u, { headers: H }); if (!r.ok) throw new Error(`GET ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const list = async () => (await get(`${url}/mods?_limit=100`)).data.map((m) => ({ id: m.id, name: m.name }));
const c = await get(url);
const out = { collection, name: c.name, owner: c.submitted_by?.username, before: await list() };
fs.writeFileSync("visibility/collection.json", JSON.stringify(out, null, 1));
if (out.owner !== "GoldensWasteland") throw new Error("not our collection");
const f = new FormData(); for (const id of mods) f.append("mod_ids[]", String(id)); f.append("sync", "true");
const r = await fetch(url, { method: "POST", headers: H, body: f });
out.status = r.status; if (!r.ok) out.error = (await r.text()).slice(0, 500);
await new Promise((s) => setTimeout(s, 3000));
out.after = await list();
const a = out.after.map((m) => m.id).sort(), w = [...mods].sort();
out.result = JSON.stringify(a) === JSON.stringify(w) ? "ok" : "different";
fs.writeFileSync("visibility/collection.json", JSON.stringify(out, null, 1));
if (out.result !== "ok") process.exit(1);
