// Copyright (c) 2026 Golden's Wasteland (Greg, Napoleon and Golden/Agginreggin). All rights reserved. See LICENSE.txt.
// Seals a player's mod.io token so only the relay and the GitHub Action can read it.
// AES-256-GCM with the shared secret TOKEN_KEY (base64, 32 bytes), set in both the Cloudflare
// Worker and this repo's Actions secrets. The sealed text is safe to show in the browser and in
// public workflow inputs. relay/worker.js has an identical seal(); keep the two in step.
// Format: base64url( 12-byte IV | ciphertext+tag ) of JSON {t: token, e: expiry unix seconds}.

const b64u = {
  enc: (bytes) => Buffer.from(bytes).toString("base64url"),
  dec: (s) => new Uint8Array(Buffer.from(String(s), "base64url")),
};

async function key(secret, usage) {
  const raw = new Uint8Array(Buffer.from(String(secret || ""), "base64"));
  if (raw.length !== 32) throw new Error("TOKEN_KEY must be 32 bytes, base64.");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [usage]);
}

export async function seal(secret, token, expires) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(secret, "encrypt"), new TextEncoder().encode(JSON.stringify({ t: token, e: expires }))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return b64u.enc(out);
}

/** Returns the token, or throws a player-readable error. */
export async function open(secret, sealed, now = Date.now() / 1000) {
  let o;
  try {
    const all = b64u.dec(sealed);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await key(secret, "decrypt"), all.slice(12));
    o = JSON.parse(new TextDecoder().decode(pt));
  } catch (e) {
    if (/TOKEN_KEY/.test(e.message)) throw e;
    throw new Error("Your mod.io sign-in couldn't be read. Sign in again.");
  }
  if (!o || typeof o.t !== "string" || !o.t) throw new Error("Your mod.io sign-in couldn't be read. Sign in again.");
  if (o.e && o.e < now) throw new Error("Your mod.io sign-in has expired. Sign in again.");
  return o.t;
}
