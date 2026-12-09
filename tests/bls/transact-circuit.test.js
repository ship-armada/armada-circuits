// ABOUTME: Runs the compiled BLS12-381 Transact circuits on the M1 witness vectors and on tampered witnesses.
// ABOUTME: Needs `npm run compile`; replaces the BN254 diff / nullifier-uniqueness / malleability tests on this branch.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { JUBJUB } = require("../../bls/js/edwards");
const { blsSuite: S } = require("../../bls/js/primitives");
const { BLS12_381_FR: R } = require("../../bls/js/fields");

const BUILD = path.join(__dirname, "../../build");
const vectors = require("../../bls/vectors/bls-vectors.json");
const scenario = (shape) => vectors.transact.find((t) => t.shape === shape);

const calculators = {};
async function calculator(shape) {
  if (!calculators[shape]) {
    const dir = path.join(BUILD, shape, `main_${shape}_js`);
    const wasm = path.join(dir, `main_${shape}.wasm`);
    if (!fs.existsSync(wasm)) throw new Error(`missing ${wasm}: run npm run compile first`);
    calculators[shape] = await require(path.join(dir, "witness_calculator.js"))(fs.readFileSync(wasm));
  }
  return calculators[shape];
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// The vectors' signer (bls/scripts/gen-vectors.js transactScenario).
const alice = S.deriveKeys(S.mnemonicToSeed("legal winner thank year wave sausage worth useful legal winner thank yellow", ""), 0);

/**
 * Recompute the output commitments and re-sign the spend message, so a tampered witness fails only at
 * the constraint under test (otherwise the signature or commitment check would fire first).
 */
function refresh(w, { recomputeCommitments = true } = {}) {
  const big = (a) => a.map(BigInt);
  if (recomputeCommitments) {
    w.commitmentsOut = w.npkOut.map((npk, j) => S.commitment(BigInt(npk), BigInt(w.token), BigInt(w.valueOut[j])).toString());
  }
  const msg = S.spendMessage(BigInt(w.merkleRoot), BigInt(w.boundParamsHash), big(w.nullifiers), big(w.commitmentsOut));
  const sig = S.eddsa.signPoseidon(Buffer.from(alice.spendingPrivateKey, "hex"), msg);
  w.signature = [sig.R8[0], sig.R8[1], sig.S].map(String);
  return w;
}
const failsAt = async (shape, w, where) => assert.rejects((await calculator(shape)).calculateWitness(w, true), where);

for (const sc of vectors.transact) {
  test(`Transact ${sc.shape}: vector witness satisfies the circuit and yields the expected public signals`, async () => {
    const wc = await calculator(sc.shape);
    const w = await wc.calculateWitness(sc.witness, true);
    assert.deepEqual(w.slice(1, 1 + sc.publicSignals.length).map(String), sc.publicSignals);
  });
}

test("Transact 2x2 rejects an unbalanced transfer (balance constraint)", async () => {
  const w = clone(scenario("2x2").witness);
  w.valueOut[0] = (BigInt(w.valueOut[0]) + 1n).toString();
  await failsAt("2x2", refresh(w), /Transact_\d+ line: 145/);
});

test("Transact 2x2 rejects spending the same note twice (distinct-input constraint)", async () => {
  const w = clone(scenario("2x2").witness);
  // Second input becomes a copy of the first: same note, path, index and nullifier, all individually valid.
  w.randomIn[1] = w.randomIn[0];
  w.valueIn[1] = w.valueIn[0];
  w.leavesIndices[1] = w.leavesIndices[0];
  w.pathElements = [...w.pathElements.slice(0, 16), ...w.pathElements.slice(0, 16)];
  w.nullifiers[1] = w.nullifiers[0];
  const total = BigInt(w.valueIn[0]) * 2n;
  w.valueOut = [total - total / 2n, total / 2n].map(String);
  await failsAt("2x2", refresh(w), /Transact_\d+ line: 159/);
});

test("Transact 1x2 rejects a malleated signature S + order (S range check)", async () => {
  const w = clone(scenario("1x2").witness);
  w.signature[2] = (BigInt(w.signature[2]) + JUBJUB.order).toString();
  await failsAt("1x2", w, /(EdDSAPoseidonVerifier_\d+ line: 33|Num2Bits_\d+ line: 29)/);
});

test("Transact 1x2 rejects a wrong nullifier (nullifier constraint)", async () => {
  const w = clone(scenario("1x2").witness);
  w.nullifiers[0] = ((BigInt(w.nullifiers[0]) + 1n) % R).toString();
  await failsAt("1x2", refresh(w), /Transact_\d+ line: 103/);
});

test("Transact 1x2 rejects a wrong Merkle root (membership constraint)", async () => {
  const w = clone(scenario("1x2").witness);
  w.merkleRoot = ((BigInt(w.merkleRoot) + 1n) % R).toString();
  await failsAt("1x2", refresh(w), /Transact_\d+ line: 97/);
});

test("Transact 1x2 rejects an output commitment that does not match its note (commitment constraint)", async () => {
  const w = clone(scenario("1x2").witness);
  w.commitmentsOut[1] = ((BigInt(w.commitmentsOut[1]) + 1n) % R).toString();
  await failsAt("1x2", refresh(w, { recomputeCommitments: false }), /Transact_\d+ line: 114/);
});

test("Transact 1x2 rejects a 2^120 output balanced by a wrapped-around value (range check)", async () => {
  const w = clone(scenario("1x2").witness);
  const total = BigInt(w.valueIn[0]);
  w.valueOut = [1n << 120n, (total - (1n << 120n) + R) % R].map(String);
  // Commitments over out-of-range values: computed directly with Poseidon (the suite refuses them).
  w.commitmentsOut = w.npkOut.map((npk, j) => S.poseidon([BigInt(npk), BigInt(w.token), BigInt(w.valueOut[j])]).toString());
  await failsAt("1x2", refresh(w, { recomputeCommitments: false }), /Num2Bits_\d+ line: 29/);
});

test("Transact 1x2 rejects a signature by a different key", async () => {
  const w = clone(scenario("1x2").witness);
  const mallory = S.deriveKeys(S.mnemonicToSeed("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", ""), 0);
  const msg = S.spendMessage(BigInt(w.merkleRoot), BigInt(w.boundParamsHash), w.nullifiers.map(BigInt), w.commitmentsOut.map(BigInt));
  const sig = S.eddsa.signPoseidon(Buffer.from(mallory.spendingPrivateKey, "hex"), msg);
  w.signature = [sig.R8[0], sig.R8[1], sig.S].map(String);
  await failsAt("1x2", w, /ForceEqualIfEnabled_\d+ line: \d+/);
});
