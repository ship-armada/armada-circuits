// ABOUTME: Tests for the reference Poseidon hash: matches circomlibjs on BN254, and the committed
// ABOUTME: BLS12-381 parameter file regenerates byte-for-byte and hashes as specified.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { generateParams, buildParamSet } = require("../../bls/js/poseidon-params");
const { makePoseidon } = require("../../bls/js/poseidon");
const { BN254_FR, BLS12_381_FR } = require("../../bls/js/fields");

test("Poseidon over BN254 with generated parameters equals circomlibjs for 1..16 inputs", async () => {
  const { buildPoseidonReference } = require("circomlibjs");
  const ref = await buildPoseidonReference();
  const ours = makePoseidon(buildParamSet(BN254_FR, "bn254-fr"));
  for (let n = 1; n <= 16; n++) {
    const inputs = Array.from({ length: n }, (_, i) => (BigInt(i + 1) * 0x1234567890abcdefn) % BN254_FR);
    const expected = BigInt(ref.F.toString(ref(inputs)));
    assert.equal(ours(inputs), expected, `n=${n}`);
  }
});

test("committed BLS12-381 parameter file regenerates byte-for-byte", () => {
  const committed = require("../../bls/params/poseidon-bls12-381.json");
  const regenerated = JSON.parse(JSON.stringify(buildParamSet(BLS12_381_FR, "bls12-381-fr")));
  assert.deepEqual(regenerated, committed);
});

test("Poseidon rejects non-canonical inputs and empty or oversized input lists", () => {
  const h = makePoseidon(require("../../bls/params/poseidon-bls12-381.json"));
  assert.throws(() => h([BLS12_381_FR]), /canonical/);
  assert.throws(() => h([-1n]), /canonical/);
  assert.throws(() => h([]), /inputs/);
  assert.throws(() => h(new Array(17).fill(1n)), /inputs/);
});

test("BLS12-381 t=3 permutation matches the hadeshash reference permutation on [0, 1, 2]", () => {
  // The hadeshash perm() applies the full permutation to the whole state; our sponge exposes it as permute().
  const fx = require("../../bls/fixtures/hadeshash/x5_255_3.json");
  const { permute } = require("../../bls/js/poseidon");
  const p = BLS12_381_FR;
  const params = generateParams(p, 3, 8, 57);
  const out = permute(p, params, [0n, 1n, 2n]);
  // Independent evaluation of the same permutation straight from the fixture's constants.
  const C = fx.roundConstants.map(BigInt);
  const M = fx.mds.map((r) => r.map(BigInt));
  const pow5 = (x) => { const x2 = (x * x) % p; return (x2 * x2 % p) * x % p; };
  let s = [0n, 1n, 2n];
  let k = 0;
  for (let r = 0; r < 65; r++) {
    s = s.map((v) => (v + C[k++]) % p);
    s = r < 4 || r >= 61 ? s.map(pow5) : [pow5(s[0]), s[1], s[2]];
    s = M.map((row) => row.reduce((acc, m, j) => (acc + m * s[j]) % p, 0n));
  }
  assert.deepEqual(out, s);
});
