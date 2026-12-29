// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE, H = { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}` };
const req = JSON.parse(fs.readFileSync("ownership/request.json", "utf8"));
const get = async (p) => { const r = await fetch(BASE + p, { headers: H }); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
const mine = []; let off = 0;
for (;;) { const j = await get(`/me/mods?game_id=264&_limit=100&_offset=${off}`); mine.push(...j.data); off += j.result_count; if (!j.result_count || off >= j.result_total) break; }
const pub = mine.filter((m) => m.visible === 1 && m.status === 1);
if (req.mode === "list") {
  fs.writeFileSync("ownership/list.json", JSON.stringify(pub.map((m) => ({ id: m.id, name: m.name, by: m.submitted_by?.username, tags: m.tags.map((t) => t.name), file: m.modfile?.id, summary: m.summary, description: m.description })), null, 1));
} else if (req.mode === "add") {
  const out = [];
  fs.mkdirSync("ownership/before", { recursive: true });
  for (const { id, line } of req.mods) {
    const m = mine.find((x) => x.id === id); // named ids may be hidden; hidden stays hidden
    if (!m) { out.push({ id, result: "not one of our mods" }); continue; }
    const old = m.description || "";
    if (old.includes("property of Golden's Wasteland") || old.includes("property of Golden&#039;s Wasteland") || old.includes("property of Golden&#39;s Wasteland")) { out.push({ id, result: "already there" }); continue; }
    fs.writeFileSync(`ownership/before/${id}.html`, old);
    const r = await fetch(`${BASE}/games/264/mods/${id}`, { method: "PUT", headers: { ...H, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ description: old + line }) });
    const after = r.ok ? (await get(`/games/264/mods/${id}`)) : null;
    out.push({ id, name: m.name, result: r.ok ? "ok" : `failed ${r.status} ${(await r.text()).slice(0, 200)}`, before: old.length, after: after?.description?.length, visible: [m.visible, after?.visible], sameFile: after ? after.modfile?.id === m.modfile?.id : null, tail: after?.description?.slice(-420) });
  }
  fs.writeFileSync("ownership/result.json", JSON.stringify(out, null, 1));
  if (out.some((o) => /failed/.test(o.result))) process.exit(1);
}
if (req.mode === "remove") {
  // takes only our own ownership paragraph off again
  const out = [];
  for (const id of req.ids) {
    const m = mine.find((x) => x.id === id), d = m.description, next = d.replace(/\n?<p><strong>Ownership<\/strong>[\s\S]*?<\/p>/, "");
    const r = await fetch(`${BASE}/games/264/mods/${id}`, { method: "PUT", headers: { ...H, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ description: next }) });
    const after = await get(`/games/264/mods/${id}`);
    out.push({ id, status: r.status, before: d.length, description: after.description, visible: after.visible, sameFile: after.modfile?.id === m.modfile?.id });
  }
  fs.writeFileSync("ownership/result.json", JSON.stringify(out, null, 1));
}
