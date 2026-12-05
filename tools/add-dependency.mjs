// Adds GW Tank Tracks (6574187) as a dependency of the published example tank.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const { id } = JSON.parse(fs.readFileSync("tank-example/tracks/published.json", "utf8"));
const r = await fetch(`${BASE}/games/264/mods/${id}/dependencies`, {
  method: "POST",
  headers: { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}`, "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams([["dependencies[]", "6574187"]]),
});
const j = await r.json().catch(() => ({}));
const out = r.ok ? `OK dependency 6574187 added to ${id}` : `FAILED ${r.status} ${JSON.stringify(j.error || j)}`;
console.log(out);
fs.writeFileSync("tank-example/tracks/dependency-result.txt", out + "\n");
if (!r.ok) process.exit(1);
