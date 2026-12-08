// ABOUTME: Tests for the Poseidon parameter generator (round numbers, Grain LFSR constants, Cauchy MDS).
// ABOUTME: Anchored to the hadeshash reference fixtures and to circomlib's published BN254 parameters.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { roundNumbers, circomlibPartialRounds, generateParams } = require("../../bls/js/poseidon-params");
const { BN254_FR, BLS12_381_FR } = require("../../bls/js/fields");

const fixture = (name) => require(path.join(__dirname, "../../bls/fixtures/hadeshash", `${name}.json`));
const hex = (v) => "0x" + v.toString(16).padStart(64, "0");

// circomlib/circomlibjs N_ROUNDS_P for t = 2..17 (BN254, x^5, 128-bit security, R_P rounded up to a multiple of t).
const CIRCOMLIB_N_ROUNDS_P = [56, 57, 56, 60, 60, 63, 64, 63, 60, 66, 60, 65, 70, 60, 64, 68];

test("round numbers reproduce circomlib's BN254 table for t = 2..17", () => {
  for (let t = 2; t <= 17; t++) {
    const { R_F, R_P } = roundNumbers(BN254_FR, t);
    assert.equal(R_F, 8, `R_F for t=${t}`);
    assert.equal(circomlibPartialRounds(BN254_FR, t), CIRCOMLIB_N_ROUNDS_P[t - 2], `R_P for t=${t} (raw ${R_P})`);
  }
});

test("round numbers match the hadeshash BLS12-381 examples (t=3: 57, t=5: 60)", () => {
  assert.equal(circomlibPartialRounds(BLS12_381_FR, 3), 57);
  assert.equal(circomlibPartialRounds(BLS12_381_FR, 5), 60);
  assert.equal(roundNumbers(BLS12_381_FR, 3).R_F, 8);
});

for (const name of ["x5_254_3", "x5_254_5", "x5_255_3", "x5_255_5"]) {
  test(`Grain constants and MDS reproduce hadeshash ${name}`, () => {
    const fx = fixture(name);
    const p = BigInt(fx.prime);
    assert.ok(p === BN254_FR || p === BLS12_381_FR, "fixture prime is one of the two fields");
    const params = generateParams(p, fx.t, fx.R_F, fx.R_P);
    assert.deepEqual(params.C.map(hex), fx.roundConstants.map((s) => hex(BigInt(s))));
    assert.deepEqual(params.M.map((row) => row.map(hex)), fx.mds.map((row) => row.map((s) => hex(BigInt(s)))));
  });
}

test("Grain constants and MDS reproduce circomlibjs's BN254 constants for every width", () => {
  // Not exported by the package, so read it from the installed package directory.
  const constantsPath = path.join(__dirname, "../../node_modules/circomlibjs/src/poseidon_constants.json");
  const circomlib = JSON.parse(require("fs").readFileSync(constantsPath, "utf8"));
  for (let t = 2; t <= 17; t++) {
    const params = generateParams(BN254_FR, t, 8, CIRCOMLIB_N_ROUNDS_P[t - 2]);
    assert.deepEqual(params.C.map(hex), circomlib.C[t - 2].map((s) => hex(BigInt(s))), `C for t=${t}`);
    assert.deepEqual(
      params.M.map((row) => row.map(hex)),
      circomlib.M[t - 2].map((row) => row.map((s) => hex(BigInt(s)))),
      `M for t=${t}`
    );
  }
});
