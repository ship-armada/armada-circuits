// ABOUTME: Armada note, key, Merkle and Transact-witness primitives, generic over field/Poseidon/curve.
// ABOUTME: blsSuite is the BLS12-381 + Jubjub instance; a BN254 suite is built in tests to replay captured data.
"use strict";
const { hmac } = require("@noble/hashes/hmac");
const { sha512 } = require("@noble/hashes/sha512");
const { pbkdf2 } = require("@noble/hashes/pbkdf2");
const { keccak_256 } = require("@noble/hashes/sha3");
const { blake2b } = require("@noble/hashes/blake2b");
const { BLS12_381_FR } = require("./fields");
const { JUBJUB, makeCurve } = require("./edwards");
const { makePoseidon } = require("./poseidon");
const { makeEddsa, leToBigInt } = require("./eddsa");

const TREE_DEPTH = 16;
const MAX_VALUE_BITS = 120n;
const HARDENED = 0x80000000;

const beToBigInt = (bytes) => BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0"));
const utf8 = (s) => new TextEncoder().encode(s);

function makeSuite({ p, poseidon, curve, eddsa, curveSeed }) {
  const fieldElement = (x, what) => {
    if (typeof x !== "bigint" || x < 0n || x >= p) throw new Error(`${what} is not a canonical field element`);
    return x;
  };

  // ── keys ──────────────────────────────────────────────────────────────
  /** BIP39 seed: PBKDF2-HMAC-SHA512(NFKD(mnemonic), "mnemonic" + NFKD(password), 2048, 64). */
  const mnemonicToSeed = (mnemonic, password = "") =>
    pbkdf2(sha512, utf8(mnemonic.normalize("NFKD")), utf8("mnemonic" + password.normalize("NFKD")), { c: 2048, dkLen: 64 });

  const masterNode = (seed) => {
    const I = hmac(sha512, utf8(curveSeed), seed);
    return { chainKey: I.slice(0, 32), chainCode: I.slice(32) };
  };
  const childHardened = (node, index) => {
    const idx = Buffer.alloc(4);
    idx.writeUInt32BE(index + HARDENED);
    const I = hmac(sha512, node.chainCode, Uint8Array.from([0, ...node.chainKey, ...idx]));
    return { chainKey: I.slice(0, 32), chainCode: I.slice(32) };
  };
  const derivePath = (seed, segments) => segments.reduce(childHardened, masterNode(seed));

  const masterPublicKey = ([x, y], nullifyingKey) => poseidon([x, y, nullifyingKey]);

  /**
   * Spending path m/44'/1984'/0'/0'/i', viewing path m/420'/1984'/0'/0'/i' (unchanged from today).
   * The 32-byte spending chain key is the EdDSA private key. The viewing private key stays an
   * ed25519 key (not curve-specific); the nullifying key is Poseidon(viewingPrivateKey mod r).
   */
  const deriveKeys = (seed, index = 0) => {
    const spending = derivePath(seed, [44, 1984, 0, 0, index]);
    const viewing = derivePath(seed, [420, 1984, 0, 0, index]);
    const spendingPublicKey = eddsa.prv2pub(spending.chainKey);
    const nullifyingKey = poseidon([beToBigInt(viewing.chainKey) % p]);
    return {
      spendingPrivateKey: Buffer.from(spending.chainKey).toString("hex"),
      spendingPublicKey,
      viewingPrivateKey: Buffer.from(viewing.chainKey).toString("hex"),
      nullifyingKey,
      masterPublicKey: masterPublicKey(spendingPublicKey, nullifyingKey),
    };
  };

  // ── notes ─────────────────────────────────────────────────────────────
  const notePublicKey = (mpk, random) => poseidon([fieldElement(mpk, "masterPublicKey"), fieldElement(random, "random")]);
  const commitment = (npk, tokenHash, value) => {
    if (value < 0n || value >= 1n << MAX_VALUE_BITS) throw new Error("note value must fit in 120 bits");
    return poseidon([npk, tokenHash, value]);
  };
  const nullifier = (nullifyingKey, leafIndex) => poseidon([nullifyingKey, BigInt(leafIndex)]);
  /** ERC20 token hash: the address as a 160-bit integer (no hashing, no reduction needed). */
  const erc20TokenHash = (address) => BigInt(address);

  // ── Merkle tree (depth 16, Poseidon(2) nodes) ─────────────────────────
  const ZERO_VALUE = beToBigInt(keccak_256(utf8("Railgun"))) % p;
  const hashLeftRight = (l, r) => poseidon([l, r]);
  const zeros = [ZERO_VALUE];
  for (let i = 1; i <= TREE_DEPTH; i++) zeros.push(hashLeftRight(zeros[i - 1], zeros[i - 1]));
  const emptyRoot = () => zeros[TREE_DEPTH];

  const levels = (leaves) => {
    if (leaves.length > 2 ** TREE_DEPTH) throw new Error("too many leaves");
    for (let i = 0; i < leaves.length; i++) {
      if (typeof leaves[i] !== "bigint") throw new Error(`leaf ${i} is missing or not a bigint`);
    }
    const out = [leaves.slice()];
    for (let lvl = 0; lvl < TREE_DEPTH; lvl++) {
      const cur = out[lvl];
      const next = [];
      for (let i = 0; i < cur.length; i += 2) next.push(hashLeftRight(cur[i], i + 1 < cur.length ? cur[i + 1] : zeros[lvl]));
      out.push(next);
    }
    return out;
  };
  const merkleRoot = (leaves) => (leaves.length === 0 ? emptyRoot() : levels(leaves)[TREE_DEPTH][0]);
  const merklePath = (leaves, index) => {
    const lv = levels(leaves);
    const path = [];
    let idx = index;
    for (let lvl = 0; lvl < TREE_DEPTH; lvl++) {
      const sib = idx ^ 1;
      path.push(sib < lv[lvl].length ? lv[lvl][sib] : zeros[lvl]);
      idx >>= 1;
    }
    return path;
  };
  /** Same left/right rule as src/lib/merkle.circom: bit i of the index set → current node is the right child. */
  const merkleRootFromPath = (leaf, path, index) => {
    let h = leaf;
    for (let lvl = 0; lvl < TREE_DEPTH; lvl++) {
      h = (index >> lvl) & 1 ? hashLeftRight(path[lvl], h) : hashLeftRight(h, path[lvl]);
    }
    return h;
  };

  // ── transaction ───────────────────────────────────────────────────────
  /** keccak256(abi.encode(boundParams)) reduced into the field. */
  const boundParamsHash = (abiEncodedBytes) => beToBigInt(keccak_256(abiEncodedBytes)) % p;

  /** Message the spender signs: Poseidon(merkleRoot, boundParamsHash, ...nullifiers, ...commitments). */
  const spendMessage = (merkleRoot_, bpHash, nullifiers, commitments) => {
    const inputs = [merkleRoot_, bpHash, ...nullifiers, ...commitments];
    if (inputs.length > 16) throw new Error("spend message takes at most 16 inputs");
    return poseidon(inputs);
  };

  /** Circuit input object for Transact(N, M) plus the public signals, in circuit order. */
  const buildTransactWitness = ({ merkleRoot: root, boundParamsHash: bp, tokenHash, spendingPublicKey, signature, nullifyingKey, inputs, outputs }) => {
    const nullifiers = inputs.map((i) => nullifier(nullifyingKey, i.leafIndex));
    const commitmentsOut = outputs.map((o) => commitment(o.npk, tokenHash, o.value));
    const witness = {
      merkleRoot: root,
      boundParamsHash: bp,
      nullifiers,
      commitmentsOut,
      token: tokenHash,
      publicKey: spendingPublicKey,
      signature: [signature.R8[0], signature.R8[1], signature.S],
      nullifyingKey,
      randomIn: inputs.map((i) => i.random),
      valueIn: inputs.map((i) => i.value),
      pathElements: inputs.flatMap((i) => i.pathElements),
      leavesIndices: inputs.map((i) => BigInt(i.leafIndex)),
      npkOut: outputs.map((o) => o.npk),
      valueOut: outputs.map((o) => o.value),
    };
    const publicSignals = [root, bp, ...nullifiers, ...commitmentsOut];
    return { witness, publicSignals };
  };

  return {
    p, poseidon, curve, eddsa, ZERO_VALUE, TREE_DEPTH,
    mnemonicToSeed, deriveKeys, masterPublicKey,
    notePublicKey, commitment, nullifier, erc20TokenHash,
    hashLeftRight, emptyRoot, merkleRoot, merklePath, merkleRootFromPath,
    boundParamsHash, spendMessage, buildTransactWitness,
  };
}

const blsPoseidon = makePoseidon(require("../params/poseidon-bls12-381.json"));
const jubjub = makeCurve(JUBJUB);
const blsSuite = makeSuite({
  p: BLS12_381_FR,
  poseidon: blsPoseidon,
  curve: jubjub,
  eddsa: makeEddsa({ curve: jubjub, poseidon: blsPoseidon, hash512: (b) => blake2b(b, { dkLen: 64 }) }),
  curveSeed: "jubjub seed",
});

module.exports = { makeSuite, blsSuite, TREE_DEPTH, leToBigInt };
