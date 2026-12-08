// ABOUTME: Tests for the twisted-Edwards reference code (Jubjub) and EdDSA-Poseidon with circomlib semantics.
// ABOUTME: Anchors: Jubjub arithmetic vs @noble/curves, and the generic EdDSA vs circomlibjs on BabyJubJub.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { jubjub: nobleJubjub } = require("@noble/curves/misc");
const { blake512 } = require("@noble/hashes/blake1");
const { JUBJUB, BABYJUBJUB_FOR_TESTS, makeCurve } = require("../../bls/js/edwards");
const { makeEddsa, jubjubEddsa } = require("../../bls/js/eddsa");
const { makePoseidon } = require("../../bls/js/poseidon");
const { buildParamSet } = require("../../bls/js/poseidon-params");
const { BN254_FR, BLS12_381_FR } = require("../../bls/js/fields");

const jj = makeCurve(JUBJUB);
const toAffine = (P) => { const a = P.toAffine(); return [a.x, a.y]; };

test("Jubjub parameters match @noble/curves (field, a = -1, d, subgroup order, cofactor)", () => {
  const c = nobleJubjub.CURVE;
  assert.equal(JUBJUB.p, BLS12_381_FR);
  assert.equal(c.p, BLS12_381_FR);
  assert.equal(JUBJUB.a, c.a);
  assert.equal(JUBJUB.a, BLS12_381_FR - 1n);
  assert.equal(JUBJUB.d, c.d);
  assert.equal(JUBJUB.order, c.n);
  assert.equal(JUBJUB.cofactor, c.h);
});

test("Base8 is 8 x the noble base point, lies on the curve and has prime order", () => {
  const G8 = toAffine(nobleJubjub.ExtendedPoint.BASE.multiply(8n));
  assert.deepEqual(JUBJUB.base8, G8);
  assert.ok(jj.inCurve(JUBJUB.base8));
  assert.deepEqual(jj.mul(JUBJUB.base8, JUBJUB.order), [0n, 1n]);
  assert.notDeepEqual(JUBJUB.base8, [0n, 1n]);
  assert.ok(jj.inSubgroup(JUBJUB.base8));
});

test("Jubjub add / mul agree with @noble/curves for assorted scalars", () => {
  const B = nobleJubjub.ExtendedPoint.BASE.multiply(8n);
  for (const k of [1n, 2n, 3n, 255n, 2n ** 128n + 7n, JUBJUB.order - 1n, 0xdeadbeefcafebaben ** 3n]) {
    assert.deepEqual(jj.mul(JUBJUB.base8, k), toAffine(B.multiply(k % JUBJUB.order)), `k=${k}`);
  }
  const P = jj.mul(JUBJUB.base8, 12345n);
  const Q = jj.mul(JUBJUB.base8, 67890n);
  assert.deepEqual(jj.add(P, Q), jj.mul(JUBJUB.base8, 12345n + 67890n));
});

test("point packing round-trips and rejects encodings that are not on the curve", () => {
  for (const k of [1n, 2n, 99n, JUBJUB.order - 1n]) {
    const P = jj.mul(JUBJUB.base8, k);
    const packed = jj.packPoint(P);
    assert.equal(packed.length, 32);
    assert.deepEqual(jj.unpackPoint(packed), P);
  }
  const bad = new Uint8Array(32).fill(0xff);
  bad[31] = 0x7f; // y = 2^255 - 1 >= p
  assert.equal(jj.unpackPoint(bad), null);
});

test("subgroup check rejects a small-order point", () => {
  // (0, -1) has order 2 on every twisted Edwards curve with a = -1.
  const order2 = [0n, BLS12_381_FR - 1n];
  assert.ok(jj.inCurve(order2));
  assert.equal(jj.inSubgroup(order2), false);
});

test("generic EdDSA-Poseidon reproduces circomlibjs signPoseidon on BabyJubJub (structure anchor)", async () => {
  const { buildEddsa } = require("circomlibjs");
  const ref = await buildEddsa();
  const ours = makeEddsa({
    curve: makeCurve(BABYJUBJUB_FOR_TESTS),
    poseidon: makePoseidon(buildParamSet(BN254_FR, "bn254-fr")),
    hash512: (bytes) => blake512(bytes),
  });
  for (const [prvHex, msg] of [
    ["0001020304050607080900010203040506070809000102030405060708090001", 1234n],
    ["ff".repeat(32), BN254_FR - 1n],
  ]) {
    const prv = Buffer.from(prvHex, "hex");
    const refSig = ref.signPoseidon(prv, ref.F.e(msg));
    const refPub = ref.prv2pub(prv);
    const sig = ours.signPoseidon(prv, msg);
    assert.deepEqual(ours.prv2pub(prv), refPub.map((v) => BigInt(ref.F.toString(v))));
    assert.deepEqual(sig.R8, refSig.R8.map((v) => BigInt(ref.F.toString(v))));
    assert.equal(sig.S, BigInt(refSig.S));
    assert.ok(ours.verifyPoseidon(msg, sig, ours.prv2pub(prv)));
  }
});

test("Jubjub EdDSA-Poseidon signs and verifies, and rejects tampering", () => {
  const prv = Buffer.from("11".repeat(32), "hex");
  const A = jubjubEddsa.prv2pub(prv);
  const msg = 0x1234567890n;
  const sig = jubjubEddsa.signPoseidon(prv, msg);
  assert.ok(jubjubEddsa.verifyPoseidon(msg, sig, A));
  assert.equal(jubjubEddsa.verifyPoseidon(msg + 1n, sig, A), false, "other message");
  assert.equal(jubjubEddsa.verifyPoseidon(msg, { ...sig, S: sig.S + JUBJUB.order }, A), false, "S >= order");
  assert.equal(jubjubEddsa.verifyPoseidon(msg, { ...sig, R8: [sig.R8[0], sig.R8[1] + 1n] }, A), false, "R8 off curve");
  const otherA = jubjubEddsa.prv2pub(Buffer.from("22".repeat(32), "hex"));
  assert.equal(jubjubEddsa.verifyPoseidon(msg, sig, otherA), false, "other key");
});

test("Jubjub EdDSA is deterministic and uses BLAKE2b-512 (differs from a BLAKE-512 variant)", () => {
  const prv = Buffer.from("33".repeat(32), "hex");
  assert.deepEqual(jubjubEddsa.signPoseidon(prv, 7n), jubjubEddsa.signPoseidon(prv, 7n));
  const blake1Variant = makeEddsa({
    curve: jj,
    poseidon: makePoseidon(require("../../bls/params/poseidon-bls12-381.json")),
    hash512: (bytes) => blake512(bytes),
  });
  assert.notDeepEqual(blake1Variant.prv2pub(prv), jubjubEddsa.prv2pub(prv));
});
