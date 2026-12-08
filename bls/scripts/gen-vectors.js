// ABOUTME: Generates bls/vectors/bls-vectors.json: known-answer vectors for every BLS12-381 primitive.
// ABOUTME: Deterministic; the Python implementation (bls/py) must reproduce every value independently.
"use strict";
const fs = require("fs");
const path = require("path");
const { blsSuite: S } = require("../js/primitives");
const { JUBJUB } = require("../js/edwards");

const s = (v) => v.toString();
const hex = (b) => Buffer.from(b).toString("hex");

function poseidonVectors() {
  const out = [];
  for (let n = 1; n <= 16; n++) {
    const seq = Array.from({ length: n }, (_, i) => BigInt(i + 1));
    const big = Array.from({ length: n }, (_, i) => (S.p - 1n - BigInt(i) * 0x1234567n) % S.p);
    out.push({ inputs: seq.map(s), output: s(S.poseidon(seq)) });
    out.push({ inputs: big.map(s), output: s(S.poseidon(big)) });
  }
  return out;
}

function keyVectors() {
  const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  const seed = S.mnemonicToSeed(mnemonic, "");
  return [0, 1].map((index) => {
    const k = S.deriveKeys(seed, index);
    return {
      mnemonic, password: "", seed: hex(seed), index,
      spendingPrivateKey: k.spendingPrivateKey,
      spendingPublicKey: k.spendingPublicKey.map(s),
      spendingPublicKeyPacked: hex(S.curve.packPoint(k.spendingPublicKey)),
      viewingPrivateKey: k.viewingPrivateKey,
      nullifyingKey: s(k.nullifyingKey),
      masterPublicKey: s(k.masterPublicKey),
    };
  });
}

function eddsaVectors() {
  const cases = [
    ["00".repeat(32), 0n],
    ["01".repeat(32), 1n],
    ["0001020304050607080910111213141516171819202122232425262728293031", 123456789n],
    ["ff".repeat(32), S.p - 1n],
  ];
  const valid = cases.map(([prvHex, msg]) => {
    const prv = Buffer.from(prvHex, "hex");
    const A = S.eddsa.prv2pub(prv);
    const sig = S.eddsa.signPoseidon(prv, msg);
    return { privateKey: prvHex, message: s(msg), publicKey: A.map(s), R8: sig.R8.map(s), S: s(sig.S), valid: true };
  });
  const base = valid[2];
  const tamper = (patch, why) => ({ ...base, ...patch, valid: false, reason: why });
  const invalid = [
    tamper({ message: s(BigInt(base.message) + 1n) }, "different message"),
    tamper({ S: s(BigInt(base.S) + JUBJUB.order) }, "S >= subgroup order"),
    tamper({ R8: [base.R8[0], s((BigInt(base.R8[1]) + 1n) % S.p)] }, "R8 not on curve"),
    tamper({ publicKey: valid[1].publicKey }, "wrong public key"),
  ];
  for (const v of invalid) {
    const ok = S.eddsa.verifyPoseidon(BigInt(v.message), { R8: v.R8.map(BigInt), S: BigInt(v.S) }, v.publicKey.map(BigInt));
    if (ok) throw new Error(`invalid vector unexpectedly verifies: ${v.reason}`);
  }
  return [...valid, ...invalid];
}

function packingVectors() {
  return [1n, 2n, 3n, 1000n, JUBJUB.order - 1n].map((k) => {
    const P = S.curve.mul(JUBJUB.base8, k);
    return { scalar: s(k), point: P.map(s), packed: hex(S.curve.packPoint(P)) };
  });
}

/** A self-contained transfer: Alice spends notes at chosen leaves, pays Bob and herself. */
function transactScenario(n, m) {
  const seed = S.mnemonicToSeed("legal winner thank year wave sausage worth useful legal winner thank yellow", "");
  const alice = S.deriveKeys(seed, 0);
  const bob = S.deriveKeys(seed, 7);
  const token = S.erc20TokenHash("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
  const leaves = Array.from({ length: Math.max(12, 4 * n) }, (_, i) => BigInt(1000 + i)); // unrelated notes
  const inputs = Array.from({ length: n }, (_, i) => {
    const random = 0x1000n + BigInt(i);
    const value = 1_000_000n * BigInt(i + 1);
    const npk = S.notePublicKey(alice.masterPublicKey, random);
    const leafIndex = 3 + 4 * i;
    leaves[leafIndex] = S.commitment(npk, token, value);
    return { random, value, leafIndex };
  });
  const root = S.merkleRoot(leaves);
  const total = inputs.reduce((a, i) => a + i.value, 0n);
  const outputs = Array.from({ length: m }, (_, j) => {
    const owner = j === 0 ? bob : alice;
    const npk = S.notePublicKey(owner.masterPublicKey, 0x2000n + BigInt(j));
    const value = j < m - 1 ? total / BigInt(m) : total - (total / BigInt(m)) * BigInt(m - 1);
    return { npk, value };
  });
  const bpHash = S.boundParamsHash(Buffer.from(`armada bls demo bound params ${n}x${m}`));
  const nullifiers = inputs.map((i) => S.nullifier(alice.nullifyingKey, i.leafIndex));
  const commitmentsOut = outputs.map((o) => S.commitment(o.npk, token, o.value));
  const msg = S.spendMessage(root, bpHash, nullifiers, commitmentsOut);
  const signature = S.eddsa.signPoseidon(Buffer.from(alice.spendingPrivateKey, "hex"), msg);
  const { witness, publicSignals } = S.buildTransactWitness({
    merkleRoot: root, boundParamsHash: bpHash, tokenHash: token,
    spendingPublicKey: alice.spendingPublicKey, signature, nullifyingKey: alice.nullifyingKey,
    inputs: inputs.map((i) => ({ ...i, pathElements: S.merklePath(leaves, i.leafIndex) })),
    outputs,
  });
  const stringify = (v) => (Array.isArray(v) ? v.map(stringify) : s(v));
  return {
    shape: `${n}x${m}`,
    leaves: leaves.map(s),
    spendMessage: s(msg),
    witness: Object.fromEntries(Object.entries(witness).map(([k, v]) => [k, stringify(v)])),
    publicSignals: publicSignals.map(s),
  };
}

const vectors = {
  description: "Known-answer vectors for Armada's BLS12-381 primitives (UNSAFE demo parameters). Spec: docs/BLS_PRIMITIVES.md.",
  field: s(S.p),
  poseidon: poseidonVectors(),
  jubjub: { packing: packingVectors() },
  keys: keyVectors(),
  eddsa: eddsaVectors(),
  merkle: {
    zeroValue: s(S.ZERO_VALUE),
    emptyRoot: s(S.emptyRoot()),
    leaves: ["1", "2", "3", "4", "5"],
    root: s(S.merkleRoot([1n, 2n, 3n, 4n, 5n])),
    pathForIndex3: S.merklePath([1n, 2n, 3n, 4n, 5n], 3).map(s),
  },
  notes: (() => {
    const mpk = 0x1234n, random = 0xabcdn, token = S.erc20TokenHash("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
    const npk = S.notePublicKey(mpk, random);
    return {
      masterPublicKey: s(mpk), random: s(random), tokenAddress: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      tokenHash: s(token), value: "1000000", notePublicKey: s(npk),
      commitment: s(S.commitment(npk, token, 1000000n)),
      nullifyingKey: "42", leafIndex: 5, nullifier: s(S.nullifier(42n, 5)),
    };
  })(),
  boundParamsHash: [
    { bytesHex: "", output: s(S.boundParamsHash(new Uint8Array(0))) },
    { bytesHex: "ff".repeat(64), output: s(S.boundParamsHash(new Uint8Array(64).fill(0xff))) },
  ],
  transact: [transactScenario(1, 2), transactScenario(2, 2), transactScenario(2, 3), transactScenario(8, 4)],
};

const out = process.argv[2] || path.join(__dirname, "../vectors/bls-vectors.json");
fs.writeFileSync(out, JSON.stringify(vectors, null, 1) + "\n");
console.log(`wrote ${out}`);
