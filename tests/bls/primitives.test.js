// ABOUTME: Tests for the note/key/Merkle primitives and the Transact witness builder.
// ABOUTME: Anchored by replaying the captured BN254 transfer fixture through the same code with BN254 Poseidon.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { blake512 } = require("@noble/hashes/blake1");
const { makeSuite, blsSuite } = require("../../bls/js/primitives");
const { makePoseidon } = require("../../bls/js/poseidon");
const { buildParamSet } = require("../../bls/js/poseidon-params");
const { makeEddsa } = require("../../bls/js/eddsa");
const { makeCurve, BABYJUBJUB_FOR_TESTS, JUBJUB } = require("../../bls/js/edwards");
const { BN254_FR, BLS12_381_FR } = require("../../bls/js/fields");

const fx = require("../fixtures/generated/transfer-1x2.json");
const big = (h) => BigInt(h.startsWith("0x") ? h : "0x" + h);

const bnPoseidon = makePoseidon(buildParamSet(BN254_FR, "bn254-fr"));
const bnSuite = makeSuite({
  p: BN254_FR,
  poseidon: bnPoseidon,
  curve: makeCurve(BABYJUBJUB_FOR_TESTS),
  eddsa: makeEddsa({ curve: makeCurve(BABYJUBJUB_FOR_TESTS), poseidon: bnPoseidon, hash512: (b) => blake512(b) }),
  curveSeed: "babyjubjub seed",
});

test("BN254 replay: note public key, commitment, nullifier and Merkle root match the captured transfer", () => {
  const nk = big(fx.keys.nullifyingKey);
  const mpk = bnSuite.masterPublicKey(fx.keys.spendingPublicKey.map(big), nk);
  const inp = fx.inputs[0];
  const npk = bnSuite.notePublicKey(mpk, big(inp.random));
  assert.equal(npk, big(inp.notePublicKey));
  const leaf = bnSuite.commitment(npk, big(inp.tokenHash), BigInt(inp.value));
  assert.equal(leaf, big(inp.merkleProof.leaf));
  assert.equal(bnSuite.nullifier(nk, BigInt(inp.leafIndex)), big(inp.nullifier));
  const root = bnSuite.merkleRootFromPath(leaf, inp.merkleProof.elements.map(big), inp.leafIndex);
  assert.equal(root, big(fx.transactionStruct.merkleRoot));
  fx.outputs.forEach((out, j) => {
    const c = bnSuite.commitment(big(out.notePublicKey), big(out.tokenHash), BigInt(out.value));
    assert.equal(c, big(fx.transactionStruct.commitments[j]));
  });
});

test("BN254 replay: the captured EdDSA signature verifies over the spend message", () => {
  const ts = fx.transactionStruct;
  const msg = bnSuite.spendMessage(big(ts.merkleRoot), big(fx.boundParamsHash), ts.nullifiers.map(big), ts.commitments.map(big));
  const sig = { R8: fx.eddsaSignature.R8.map(big), S: big(fx.eddsaSignature.S) };
  assert.ok(bnSuite.eddsa.verifyPoseidon(msg, sig, fx.keys.spendingPublicKey.map(big)));
});

test("BN254 replay: witness builder reproduces the captured public signals", () => {
  const w = bnSuite.buildTransactWitness({
    merkleRoot: big(fx.transactionStruct.merkleRoot),
    boundParamsHash: big(fx.boundParamsHash),
    tokenHash: big(fx.inputs[0].tokenHash),
    spendingPublicKey: fx.keys.spendingPublicKey.map(big),
    signature: { R8: fx.eddsaSignature.R8.map(big), S: big(fx.eddsaSignature.S) },
    nullifyingKey: big(fx.keys.nullifyingKey),
    inputs: fx.inputs.map((i) => ({ random: big(i.random), value: BigInt(i.value), leafIndex: i.leafIndex, pathElements: i.merkleProof.elements.map(big) })),
    outputs: fx.outputs.map((o) => ({ npk: big(o.notePublicKey), value: BigInt(o.value) })),
  });
  assert.deepEqual(w.publicSignals.map(String), fx.publicSignals.map((h) => big(h).toString()));
});

test("ZERO_VALUE is keccak256('Railgun') mod r, and differs from BN254's", () => {
  assert.equal(bnSuite.ZERO_VALUE, BigInt("0x0488f89b25bc7011eaf6a5edce71aeafb9fe706faa3c0a5cd9cbe868ae3b9ffc"));
  assert.ok(blsSuite.ZERO_VALUE < BLS12_381_FR);
  assert.notEqual(blsSuite.ZERO_VALUE, bnSuite.ZERO_VALUE);
});

test("empty-tree root is the depth-16 fold of ZERO_VALUE", () => {
  let z = blsSuite.ZERO_VALUE;
  for (let i = 0; i < 16; i++) z = blsSuite.hashLeftRight(z, z);
  assert.equal(blsSuite.emptyRoot(), z);
  assert.equal(blsSuite.merkleRoot([]), z);
});

test("sparse Merkle tree root and paths agree", () => {
  const leaves = [11n, 22n, 33n, 44n, 55n];
  const root = blsSuite.merkleRoot(leaves);
  leaves.forEach((leaf, i) => {
    assert.equal(blsSuite.merkleRootFromPath(leaf, blsSuite.merklePath(leaves, i), i), root);
  });
});

test("BLS key derivation: deterministic, uses the 'jubjub seed' domain, keys are valid", () => {
  const seed = Uint8Array.from({ length: 64 }, (_, i) => i);
  const k = blsSuite.deriveKeys(seed, 0);
  assert.deepEqual(blsSuite.deriveKeys(seed, 0), k);
  assert.notDeepEqual(blsSuite.deriveKeys(seed, 1).spendingPrivateKey, k.spendingPrivateKey);
  assert.ok(makeCurve(JUBJUB).inSubgroup(k.spendingPublicKey));
  assert.ok(k.nullifyingKey < BLS12_381_FR && k.masterPublicKey < BLS12_381_FR);
  const bnKeys = bnSuite.deriveKeys(seed, 0);
  assert.notDeepEqual(bnKeys.spendingPrivateKey, k.spendingPrivateKey, "different HMAC domain");
});

test("BIP39 seed derivation matches the standard test vector", () => {
  // Trezor BIP39 vector: "abandon x11 about", passphrase "TREZOR".
  const seed = blsSuite.mnemonicToSeed("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", "TREZOR");
  assert.equal(Buffer.from(seed).toString("hex"), "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04");
});

test("value range and input-count checks", () => {
  assert.throws(() => blsSuite.commitment(1n, 2n, 1n << 120n), /value/);
  assert.throws(() => blsSuite.spendMessage(0n, 0n, new Array(9).fill(0n), new Array(6).fill(0n)), /inputs/);
});
