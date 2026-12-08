// ABOUTME: Prime-field constants and small BigInt helpers shared by the BLS12-381 reference code.
// ABOUTME: BN254's scalar field is kept only to anchor the generators against circomlib.
"use strict";

/** Order of the BLS12-381 scalar field (the circuit's native field). */
const BLS12_381_FR = 52435875175126190479447740508185965837690552500527637822603658699938581184513n;

/** Order of the BN254 scalar field (today's circuits); used only for cross-checks. */
const BN254_FR = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

function mod(a, p) {
  const r = a % p;
  return r < 0n ? r + p : r;
}

function powMod(base, exp, p) {
  let result = 1n;
  let b = mod(base, p);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % p;
    b = (b * b) % p;
    e >>= 1n;
  }
  return result;
}

function invMod(a, p) {
  if (mod(a, p) === 0n) throw new Error("inverse of zero");
  return powMod(a, p - 2n, p);
}

/** Legendre symbol: 1 for a non-zero square, p-1 for a non-square, 0 for zero. */
function legendre(a, p) {
  return powMod(a, (p - 1n) / 2n, p);
}

/**
 * Square root mod an odd prime p (Tonelli-Shanks), or null when a is not a square.
 * Returns the root r with r <= (p-1)/2; the other root is p - r.
 */
function sqrtMod(a, p) {
  a = mod(a, p);
  if (a === 0n) return 0n;
  if (legendre(a, p) !== 1n) return null;
  let q = p - 1n;
  let s = 0n;
  while ((q & 1n) === 0n) { q >>= 1n; s++; }
  let z = 2n;
  while (legendre(z, p) !== p - 1n) z++;
  let m = s;
  let c = powMod(z, q, p);
  let t = powMod(a, q, p);
  let r = powMod(a, (q + 1n) / 2n, p);
  while (t !== 1n) {
    let i = 0n;
    let t2 = t;
    while (t2 !== 1n) { t2 = (t2 * t2) % p; i++; }
    const b = powMod(c, 1n << (m - i - 1n), p);
    m = i;
    c = (b * b) % p;
    t = (t * c) % p;
    r = (r * b) % p;
  }
  return r <= (p - 1n) / 2n ? r : p - r;
}

/** log2 of a positive BigInt as a float, accurate to double precision. */
function log2Big(x) {
  const bits = x.toString(2).length;
  if (bits <= 53) return Math.log2(Number(x));
  const shift = BigInt(bits - 53);
  return Math.log2(Number(x >> shift)) + Number(shift);
}

module.exports = { BLS12_381_FR, BN254_FR, mod, powMod, invMod, sqrtMod, log2Big };
