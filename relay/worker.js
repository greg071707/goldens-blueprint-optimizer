// Cloudflare Worker: lets the optimizer website start the "Optimize blueprint" workflow without
// players needing a GitHub account. The GitHub key lives here as a secret, never in the website.
//
// Settings (Worker → Settings → Variables and Secrets):
//   GITHUB_TOKEN    (secret)  fine-grained token: this repo only, permission "Actions: Read and write"
//   GITHUB_REPO     (text)    greg071707/goldens-blueprint-optimizer
//   ALLOWED_ORIGIN  (text)    https://greg071707.github.io
//   SERVER_PASSWORD (secret)  optional: players must type this (pin it in Discord)
//   LIMIT_PER_HOUR  (text)    optional, default 6 previews per player per hour (publishes: half that)

const memHits = new Map();

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || "").replace(/\/+$/, "");
    const cors = { "Access-Control-Allow-Origin": allowed || "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" };
    const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method === "GET") return reply(200, { ok: true, service: "Golden's Wasteland optimizer relay" });
    if (request.method !== "POST") return reply(405, { error: "POST only" });
    if (allowed && origin !== allowed) return reply(403, { error: "Requests have to come from the optimizer website." });

    let b;
    try { b = await request.json(); } catch { return reply(400, { error: "Bad request." }); }
    const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
    const action = b.action === "publish" ? "publish" : "preview";
    const link = str(b.link, 300);
    if (!/^https:\/\/(www\.)?mod\.io\/g\/[\w-]+\/m\/[\w-]+/i.test(link)) return reply(400, { error: "That needs to be a mod.io blueprint link." });
    const player = str(b.player, 40);
    if (!player) return reply(400, { error: "Add your in-game name." });
    const options = JSON.stringify(b.options || {}).slice(0, 500);
    if (env.SERVER_PASSWORD && str(b.password, 100) !== env.SERVER_PASSWORD) return reply(403, { error: "Wrong server password. It's pinned in the Discord." });

    let id = str(b.id, 20).replace(/[^\w-]/g, "");
    if (action === "publish" && !id) return reply(400, { error: "Preview it first." });
    if (action === "preview") id = (Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 4)).toUpperCase();

    const base = Number(env.LIMIT_PER_HOUR || 6);
    const limit = action === "publish" ? Math.max(1, Math.floor(base / 2)) : base;
    const ip = request.headers.get("CF-Connecting-IP") || "?";
    const keys = [`${action}:ip:${ip}`, `${action}:p:${player.toLowerCase()}`];
    const hour = Math.floor(Date.now() / 3600000);
    for (const k of keys) if ((await getHits(env, k, hour)) >= limit) return reply(429, { error: `Slow down: max ${limit} ${action}s per hour. Try again later.` });

    const gh = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/optimize.yml/dispatches`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "goldens-wasteland-optimizer-relay", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { link, player, options, publish: action === "publish" ? "true" : "false", request_id: action === "publish" ? `${id}-pub` : id } }),
    });
    if (gh.status !== 204) {
      console.log("GitHub said", gh.status, await gh.text());
      return reply(502, { error: "The optimizer couldn't be started right now. Try again in a few minutes." });
    }
    for (const k of keys) await addHit(env, k, hour);
    return reply(200, { ok: true, id: action === "publish" ? `${id}-pub` : id });
  },
};

async function getHits(env, key, hour) {
  if (env.RATE) return Number((await env.RATE.get(`${key}:${hour}`)) || 0);
  const e = memHits.get(key);
  return e && e.hour === hour ? e.n : 0;
}
async function addHit(env, key, hour) {
  const n = (await getHits(env, key, hour)) + 1;
  if (env.RATE) await env.RATE.put(`${key}:${hour}`, String(n), { expirationTtl: 7200 });
  else memHits.set(key, { hour, n });
}
