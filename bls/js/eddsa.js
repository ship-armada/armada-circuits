// ABOUTME: EdDSA-Poseidon with circomlibjs semantics, generic over curve / Poseidon / 512-bit hash.
// ABOUTME: Armada's BLS12-381 instance (jubjubEddsa) uses Jubjub, BLS12-381 Poseidon and BLAKE2b-512.
"use strict";
const { blake2b } = require("@noble/hashes/blake2b");
const { JUBJUB, makeCurve } = require("./edwards");
const { makePoseidon } = require("./poseidon");

const leToBigInt = (bytes) => {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  return v;
};
const bigIntToLe32 = (v) => {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  if (v !== 0n) throw new Error("value does not fit in 32 bytes");
  return out;
};

/** Clamp as circomlibjs pruneBuffer: clear the low 3 bits and bit 255, set bit 254. */
const prune = (h) => {
  const b = Uint8Array.from(h);
  b[0] &= 0xf8;
  b[31] &= 0x7f;
  b[31] |= 0x40;
  return b;
};

function makeEddsa({ curve, poseidon, hash512 }) {
  const { base8, order, p } = curve.params;

  const expand = (prv) => {
    const h = hash512(Uint8Array.from(prv));
    if (h.length !== 64) throw new Error("hash512 must return 64 bytes");
    const sBuff = prune(h.slice(0, 32));
    return { s: leToBigInt(sBuff), prefix: h.slice(32, 64) };
  };

  /** Public key A = (s >> 3) * Base8. */
  const prv2pub = (prv) => curve.mul(base8, expand(prv).s >> 3n);

  /** Deterministic signature over one field element msg: { R8, S }. */
  const signPoseidon = (prv, msg) => {
    if (msg < 0n || msg >= p) throw new Error("message is not a canonical field element");
    const { s, prefix } = expand(prv);
    const A = curve.mul(base8, s >> 3n);
    const r = leToBigInt(hash512(Uint8Array.from([...prefix, ...bigIntToLe32(msg)]))) % order;
    const R8 = curve.mul(base8, r);
    const hm = poseidon([R8[0], R8[1], A[0], A[1], msg]);
    const S = (r + hm * s) % order;
    return { R8, S };
  };

  /** Checks S < order, R8 and A on the curve, and S*Base8 == R8 + (8*hm)*A. */
  const verifyPoseidon = (msg, sig, A) => {
    if (!sig || !Array.isArray(sig.R8) || sig.R8.length !== 2 || typeof sig.S !== "bigint") return false;
    if (!Array.isArray(A) || A.length !== 2) return false;
    if (!curve.inCurve(sig.R8) || !curve.inCurve(A)) return false;
    if (sig.S < 0n || sig.S >= order) return false;
    if (msg < 0n || msg >= p) return false;
    const hm = poseidon([sig.R8[0], sig.R8[1], A[0], A[1], msg]);
    const left = curve.mul(base8, sig.S);
    const right = curve.add(sig.R8, curve.mul(A, hm * 8n));
    return left[0] === right[0] && left[1] === right[1];
  };

  return { prv2pub, signPoseidon, verifyPoseidon };
}

const jubjubEddsa = makeEddsa({
  curve: makeCurve(JUBJUB),
  poseidon: makePoseidon(require("../params/poseidon-bls12-381.json")),
  hash512: (bytes) => blake2b(bytes, { dkLen: 64 }),
});

module.exports = { makeEddsa, jubjubEddsa, leToBigInt, bigIntToLe32 };
