// ABOUTME: Checks that the committed vectors and circom Poseidon constants are exactly what the generators produce.
// ABOUTME: The Python implementation separately recomputes every value (bls/py, run by scripts/test-bls.sh).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

test("committed vectors regenerate byte-for-byte", () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bls-vectors-")), "v.json");
  execFileSync(process.execPath, [path.join(__dirname, "../../bls/scripts/gen-vectors.js"), tmp]);
  const committed = fs.readFileSync(path.join(__dirname, "../../bls/vectors/bls-vectors.json"), "utf8");
  assert.equal(fs.readFileSync(tmp, "utf8"), committed);
});

test("committed circom Poseidon constants regenerate byte-for-byte from bls/params", () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bls-circom-")), "c.circom");
  execFileSync(process.execPath, [path.join(__dirname, "../../bls/scripts/gen-circom-poseidon-constants.js"), tmp]);
  const committed = fs.readFileSync(path.join(__dirname, "../../src/lib/bls/poseidon_constants.circom"), "utf8");
  assert.equal(fs.readFileSync(tmp, "utf8"), committed);
});
