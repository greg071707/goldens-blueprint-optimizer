// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE, H = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const { mode, ids, names, keep = [] } = JSON.parse(fs.readFileSync("visibility/request.json", "utf8"));
const get = async (p) => { const r = await fetch(BASE + p, { headers: H }); if (!r.ok) throw new Error(`${p.split("?")[0]} ${r.status}`); return r.json(); };
const mine = []; let off = 0;
for (;;) { const j = await get(`/me/mods?game_id=264&_limit=100&_offset=${off}`); mine.push(...j.data); off += j.result_count; if (!j.result_count || off >= j.result_total) break; }
const brief = (m) => ({ id: m.id, name: m.name, by: m.submitted_by?.username, visible: m.visible, status: m.status, file: m.modfile?.id });
const deps = async (id) => (await get(`/games/264/mods/${id}/dependencies?_limit=100`)).data.map((d) => ({ id: d.mod_id, name: d.name }));
const out = { mode, at: new Date().toISOString() };
if (mode === "check") {
  out.matching = mine.filter((m) => new RegExp(names, "i").test(m.name)).map(brief);
  out.usedBy = [];
  for (const m of mine) for (const d of await deps(m.id)) out.usedBy.push({ mod: m.id, name: m.name, needs: d.id, needsName: d.name });
  out.packDependencies = await deps(6633491);
} else if (mode === "hide" || mode === "show") {
  const want = mode === "hide" ? 0 : 1;
  out.results = [];
  for (const id of ids) {
    const m = mine.find((x) => x.id === id);
    if (!m || keep.includes(id)) { out.results.push({ id, result: "skipped" }); continue; }
    const r = await fetch(`${BASE}/games/264/mods/${id}`, { method: "PUT", headers: { ...H, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ visible: String(want) }) });
    const body = r.ok ? "" : (await r.text()).slice(0, 200);
    const a = r.ok ? await get(`/games/264/mods/${id}`) : null;
    out.results.push({ id, name: m.name, before: m.visible, after: a?.visible, sameFile: a ? a.modfile?.id === m.modfile?.id : null, result: r.ok && a.visible === want ? "ok" : `failed ${r.status} ${body}` });
  }
}
fs.writeFileSync("visibility/result.json", JSON.stringify(out, null, 1));
if (out.results?.some((o) => o.result.startsWith("failed"))) process.exit(1);
