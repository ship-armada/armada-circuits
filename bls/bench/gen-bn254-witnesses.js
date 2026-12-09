// ABOUTME: Builds BN254 Transact witnesses for the benchmark shapes with the same scenario recipe as the BLS12-381
// ABOUTME: vectors, using the generic primitives in BN254 mode (shown to reproduce today's SDK in tests/bls/primitives.test.js).
"use strict";
const fs = require("fs");
const path = require("path");
const { blake512 } = require("@noble/hashes/blake1");
const { makeSuite } = require("../js/primitives");
const { makePoseidon } = require("../js/poseidon");
const { buildParamSet } = require("../js/poseidon-params");
const { makeEddsa } = require("../js/eddsa");
const { makeCurve, BABYJUBJUB_FOR_TESTS } = require("../js/edwards");
const { BN254_FR } = require("../js/fields");

const poseidon = makePoseidon(buildParamSet(BN254_FR, "bn254-fr"));
const curve = makeCurve(BABYJUBJUB_FOR_TESTS);
const S = makeSuite({ p: BN254_FR, poseidon, curve, eddsa: makeEddsa({ curve, poseidon, hash512: (b) => blake512(b) }), curveSeed: "babyjubjub seed" });

/** Same recipe as bls/scripts/gen-vectors.js transactScenario, on BN254. */
function scenario(n, m) {
  const seed = S.mnemonicToSeed("legal winner thank year wave sausage worth useful legal winner thank yellow", "");
  const alice = S.deriveKeys(seed, 0);
  const bob = S.deriveKeys(seed, 7);
  const token = S.erc20TokenHash("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
  const leaves = Array.from({ length: Math.max(12, 4 * n) }, (_, i) => BigInt(1000 + i));
  const inputs = Array.from({ length: n }, (_, i) => {
    const random = 0x1000n + BigInt(i);
    const value = 1_000_000n * BigInt(i + 1);
    const leafIndex = 3 + 4 * i;
    leaves[leafIndex] = S.commitment(S.notePublicKey(alice.masterPublicKey, random), token, value);
    return { random, value, leafIndex };
  });
  const root = S.merkleRoot(leaves);
  const total = inputs.reduce((a, i) => a + i.value, 0n);
  const outputs = Array.from({ length: m }, (_, j) => {
    const owner = j === 0 ? bob : alice;
    const value = j < m - 1 ? total / BigInt(m) : total - (total / BigInt(m)) * BigInt(m - 1);
    return { npk: S.notePublicKey(owner.masterPublicKey, 0x2000n + BigInt(j)), value };
  });
  const bp = S.boundParamsHash(Buffer.from(`armada bls demo bound params ${n}x${m}`));
  const nullifiers = inputs.map((i) => S.nullifier(alice.nullifyingKey, i.leafIndex));
  const commitments = outputs.map((o) => S.commitment(o.npk, token, o.value));
  const signature = S.eddsa.signPoseidon(Buffer.from(alice.spendingPrivateKey, "hex"), S.spendMessage(root, bp, nullifiers, commitments));
  const { witness, publicSignals } = S.buildTransactWitness({
    merkleRoot: root, boundParamsHash: bp, tokenHash: token, spendingPublicKey: alice.spendingPublicKey, signature,
    nullifyingKey: alice.nullifyingKey, inputs: inputs.map((i) => ({ ...i, pathElements: S.merklePath(leaves, i.leafIndex) })), outputs,
  });
  const str = (v) => (Array.isArray(v) ? v.map(str) : v.toString());
  return { shape: `${n}x${m}`, witness: Object.fromEntries(Object.entries(witness).map(([k, v]) => [k, str(v)])), publicSignals: publicSignals.map(String) };
}

const out = process.argv[2] || path.join(__dirname, "witnesses-bn254.json");
fs.writeFileSync(out, JSON.stringify([[1, 2], [2, 2], [2, 3], [8, 4]].map(([n, m]) => scenario(n, m)), null, 1) + "\n");
console.log(`wrote ${out}`);
