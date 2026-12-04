import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOptions, cleanName } from "../tools/optimize-request.mjs";

test("parseOptions keeps only known options with safe values", () => {
  assert.deepEqual(parseOptions('{"mode":"goldens","conveyors":true,"platforms":"yes","armor":"toLight","targetKg":"12000","evil":1}'), {
    mode: "goldens", conveyors: true, platforms: false, combo: false, armor: "toLight", targetKg: 12000,
  });
});

test("parseOptions falls back to safe defaults on junk", () => {
  assert.deepEqual(parseOptions("not json"), { mode: "vanilla", conveyors: false, platforms: false, combo: false, armor: undefined, targetKg: undefined });
  assert.equal(parseOptions('{"armor":"toPurple","targetKg":-5}').armor, undefined);
  assert.equal(parseOptions('{"targetKg":-5}').targetKg, undefined);
});

test("cleanName trims the requester's name to something printable", () => {
  assert.equal(cleanName("  Greg\u0000 <b>  "), "Greg <b>");
  assert.equal(cleanName(""), "a player");
  assert.equal(cleanName("x".repeat(100)).length, 40);
});
