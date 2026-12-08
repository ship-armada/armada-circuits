// ABOUTME: Reference Poseidon sponge with circomlib semantics (state = [0, ...inputs], output state[0]),
// ABOUTME: parameterised by a generated parameter set so the same code serves BN254 and BLS12-381.
"use strict";

const pow5 = (x, p) => {
  const x2 = (x * x) % p;
  return (((x2 * x2) % p) * x) % p;
};

/** Full Poseidon permutation of a state of width t = state.length. */
function permute(p, { C, M }, state, RF = 8) {
  const t = state.length;
  const RP = C.length / t - RF;
  let s = state.slice();
  for (let r = 0; r < RF + RP; r++) {
    s = s.map((v, i) => (v + C[r * t + i]) % p);
    if (r < RF / 2 || r >= RF / 2 + RP) s = s.map((v) => pow5(v, p));
    else s[0] = pow5(s[0], p);
    s = M.map((row) => row.reduce((acc, m, j) => (acc + m * s[j]) % p, 0n));
  }
  return s;
}

/**
 * Returns hash(inputs) for 1..16 field-element inputs. Inputs must be canonical (0 <= x < p);
 * non-canonical values are rejected rather than reduced so no two encodings alias.
 */
function makePoseidon(paramSet) {
  const p = BigInt(paramSet.p);
  const RF = paramSet.R_F;
  const cache = new Map();
  const paramsFor = (t) => {
    if (!cache.has(t)) {
      const w = paramSet.widths[t];
      cache.set(t, { C: w.C.map(BigInt), M: w.M.map((row) => row.map(BigInt)) });
    }
    return cache.get(t);
  };
  const hash = (inputs) => {
    if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 16) {
      throw new Error("Poseidon takes 1..16 inputs");
    }
    const xs = inputs.map(BigInt);
    for (const x of xs) if (x < 0n || x >= p) throw new Error("Poseidon input is not a canonical field element");
    return permute(p, paramsFor(xs.length + 1), [0n, ...xs], RF)[0];
  };
  hash.p = p;
  return hash;
}

module.exports = { makePoseidon, permute };
