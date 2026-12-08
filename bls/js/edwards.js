// ABOUTME: Affine twisted-Edwards arithmetic (a*x^2 + y^2 = 1 + d*x^2*y^2) with circomlib-format point packing.
// ABOUTME: Defines the Jubjub parameters used by Armada's BLS12-381 circuits (and BabyJubJub for anchor tests).
"use strict";
const { BLS12_381_FR, BN254_FR, mod, invMod, sqrtMod } = require("./fields");

/**
 * Jubjub (Zcash Sapling's embedded curve) over the BLS12-381 scalar field.
 * base8 is 8 * the @noble/curves jubjub base point, a generator of the prime-order subgroup.
 */
const JUBJUB = Object.freeze({
  name: "jubjub",
  p: BLS12_381_FR,
  a: BLS12_381_FR - 1n,
  d: 19257038036680949359750312669786877991949435402254120286184196891950884077233n,
  order: 6554484396890773809930967563523245729705921265872317281365359162392183254199n,
  cofactor: 8n,
  base8: Object.freeze([
    52363696936650001301287582521711853146588465673974699354184720335305084401224n,
    12024993157431732930272824407495979791132374572895036891122288541794509830761n,
  ]),
});

/** circomlib's BabyJubJub over BN254 Fr. Only used to anchor the generic code against circomlibjs. */
const BABYJUBJUB_FOR_TESTS = Object.freeze({
  name: "babyjubjub",
  p: BN254_FR,
  a: 168700n,
  d: 168696n,
  order: 2736030358979909402780800718157159386076813972158567259200215660948447373041n,
  cofactor: 8n,
  base8: Object.freeze([
    5299619240641551281634865583518297030282874472190772894086521144482721001553n,
    16950150798460657717958625567821834550301663161624707787222815936182638968203n,
  ]),
});

function makeCurve(params) {
  const { p, a, d, order } = params;
  const IDENTITY = [0n, 1n];

  const inCurve = ([x, y]) => {
    if (x < 0n || x >= p || y < 0n || y >= p) return false;
    const x2 = (x * x) % p;
    const y2 = (y * y) % p;
    return mod(a * x2 + y2 - 1n - ((d * x2) % p) * y2, p) === 0n;
  };

  const add = ([x1, y1], [x2, y2]) => {
    const t = (((d * x1) % p) * ((x2 * y1) % p) % p) * y2 % p;
    const x3 = mod((x1 * y2 + y1 * x2) * invMod(1n + t, p), p);
    const y3 = mod((y1 * y2 - a * x1 * x2) * invMod(mod(1n - t, p), p), p);
    return [x3, y3];
  };

  /** k * P for any k >= 0 (not reduced mod the order). */
  const mul = (P, k) => {
    if (k < 0n) throw new Error("negative scalar");
    let R = IDENTITY;
    let Q = P;
    while (k > 0n) {
      if (k & 1n) R = add(R, Q);
      Q = add(Q, Q);
      k >>= 1n;
    }
    return R;
  };

  const isIdentity = ([x, y]) => x === 0n && y === 1n;
  const inSubgroup = (P) => inCurve(P) && isIdentity(mul(P, order));

  /** 32 bytes: y little-endian, top bit set when x > (p-1)/2 (circomlib babyjub.packPoint format). */
  const packPoint = ([x, y]) => {
    const out = new Uint8Array(32);
    let v = y;
    for (let i = 0; i < 32; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
    if (x > (p - 1n) / 2n) out[31] |= 0x80;
    return out;
  };

  /** Inverse of packPoint; null when y >= p or no x exists. */
  const unpackPoint = (bytes) => {
    if (bytes.length !== 32) return null;
    const b = Uint8Array.from(bytes);
    const negative = (b[31] & 0x80) !== 0;
    b[31] &= 0x7f;
    let y = 0n;
    for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(b[i]);
    if (y >= p) return null;
    const y2 = (y * y) % p;
    const den = mod(a - d * y2, p);
    if (den === 0n) return null;
    const x2 = mod((1n - y2) * invMod(den, p), p);
    const root = sqrtMod(x2, p);
    if (root === null) return null;
    if (root === 0n && negative) return null;
    const x = negative ? mod(p - root, p) : root;
    return [x, y];
  };

  return { params, IDENTITY, inCurve, add, mul, inSubgroup, packPoint, unpackPoint };
}

module.exports = { JUBJUB, BABYJUBJUB_FOR_TESTS, makeCurve };
