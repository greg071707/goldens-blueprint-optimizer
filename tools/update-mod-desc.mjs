// Updates the description of the published GW Tank Tracks mod from tank-example/mod/description.html.
import fs from "node:fs";
const BASE = process.env.MODIO_API_BASE || "https://g-264.modapi.io/v1";
const { id } = JSON.parse(fs.readFileSync("tank-example/mod/published.json", "utf8"));
const body = new URLSearchParams({ description: fs.readFileSync("tank-example/mod/description.html", "utf8") });
const r = await fetch(`${BASE}/games/264/mods/${id}`, {
  method: "PUT",
  headers: { Accept: "application/json", Authorization: `Bearer ${process.env.MODIO_WRITE_TOKEN}`, "Content-Type": "application/x-www-form-urlencoded" },
  body,
});
const j = await r.json().catch(() => ({}));
const out = r.ok ? `OK ${id} description ${j.description?.length} chars, updated ${new Date().toISOString()}` : `FAILED ${r.status} ${JSON.stringify(j.error || j)}`;
console.log(out);
fs.writeFileSync("tank-example/mod/description-result.txt", out + "\n");
if (!r.ok) process.exit(1);
