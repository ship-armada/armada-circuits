// ABOUTME: Checks the BLS12-381 circom templates (Poseidon, bitify, Jubjub, EdDSA) against the JS reference,
// ABOUTME: including rejection of invalid witnesses. Compiles tests/bls/circuits/*.circom with --prime bls12381.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { blsSuite: S } = require("../../bls/js/primitives");
const { JUBJUB, makeCurve } = require("../../bls/js/edwards");
const { BLS12_381_FR: R } = require("../../bls/js/fields");

const ROOT = path.join(__dirname, "../..");
const OUT = path.join(ROOT, "build/bls-test");
const CIRCOM = process.env.CIRCOM_BIN || "circom";
const jj = makeCurve(JUBJUB);

const calculators = {};
async function calculator(name) {
  if (!calculators[name]) {
    fs.mkdirSync(OUT, { recursive: true });
    execFileSync(CIRCOM, [path.join(__dirname, "circuits", `${name}.circom`), "--wasm", "--prime", "bls12381", "-o", OUT, "--O1"], { stdio: "pipe" });
    const dir = path.join(OUT, `${name}_js`);
    const builder = require(path.join(dir, "witness_calculator.js"));
    calculators[name] = await builder(fs.readFileSync(path.join(dir, `${name}.wasm`)));
  }
  return calculators[name];
}

/** Witness values for the main component's outputs (they follow the constant 1 at index 0). */
async function outputs(name, input, nOut) {
  const wc = await calculator(name);
  const w = await wc.calculateWitness(stringify(input), true);
  return w.slice(1, 1 + nOut);
}
async function rejects(name, input) {
  const wc = await calculator(name);
  await assert.rejects(wc.calculateWitness(stringify(input), true));
}
const stringify = (v) => (Array.isArray(v) ? v.map(stringify) : typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stringify(x)])) : v.toString());

test("circom Poseidon(n) matches the reference for n = 1..16", async () => {
  const x = [];
  const expected = [];
  for (let n = 1; n <= 16; n++) {
    const ins = Array.from({ length: n }, (_, i) => (R - 1n - BigInt(n * 100 + i) * 0x9e3779b97f4a7c15n) % R);
    x.push(...ins);
    expected.push(S.poseidon(ins));
  }
  assert.deepEqual(await outputs("poseidon_all", { x }, 16), expected);
});

test("circom Jubjub add, double, fixed- and variable-base multiplication match the reference", async () => {
  const p = jj.mul(JUBJUB.base8, 123456789n);
  const q = jj.mul(JUBJUB.base8, 987654321n);
  for (const k of [0n, 1n, 2n, 0xdeadbeefn, JUBJUB.order - 1n, (1n << 252n) - 1n]) {
    const out = await outputs("jubjub_ops", { p, q, k }, 8);
    assert.deepEqual(out.slice(0, 2), jj.add(p, q), "sum");
    assert.deepEqual(out.slice(2, 4), jj.add(p, p), "double");
    assert.deepEqual(out.slice(4, 6), jj.mul(JUBJUB.base8, k), `k*Base8 k=${k}`);
    assert.deepEqual(out.slice(6, 8), jj.mul(p, k), `k*P k=${k}`);
  }
});

test("circom Jubjub check rejects an off-curve point", async () => {
  const p = jj.mul(JUBJUB.base8, 5n);
  await rejects("jubjub_ops", { p: [p[0], (p[1] + 1n) % R], q: p, k: 1n });
});

test("strict bit decomposition accepts r - 1 and rejects the bits of r (alias)", async () => {
  const bitsOf = (v) => Array.from({ length: 255 }, (_, i) => (v >> BigInt(i)) & 1n);
  const out = await outputs("bits_strict", { x: R - 1n, bits: bitsOf(R - 1n) }, 256);
  assert.deepEqual(out.slice(0, 255), bitsOf(R - 1n));
  assert.equal(out[255], R - 1n);
  await rejects("bits_strict", { x: 0n, bits: bitsOf(R) });
  await rejects("bits_strict", { x: 0n, bits: bitsOf((1n << 255n) - 1n) });
});

const eddsaInput = (prvHex, msg) => {
  const prv = Buffer.from(prvHex, "hex");
  const A = S.eddsa.prv2pub(prv);
  const sig = S.eddsa.signPoseidon(prv, msg);
  return { enabled: 1n, Ax: A[0], Ay: A[1], S: sig.S, R8x: sig.R8[0], R8y: sig.R8[1], M: msg };
};

test("circom EdDSA verifier accepts every valid reference signature in the vectors", async () => {
  const v = require("../../bls/vectors/bls-vectors.json");
  for (const e of v.eddsa.filter((x) => x.valid)) {
    await outputs("eddsa_verify", { enabled: 1n, Ax: e.publicKey[0], Ay: e.publicKey[1], S: e.S, R8x: e.R8[0], R8y: e.R8[1], M: e.message }, 0);
  }
});

test("circom EdDSA verifier rejects tampered signatures", async () => {
  const good = eddsaInput("0001020304050607080910111213141516171819202122232425262728293031", 123456789n);
  await rejects("eddsa_verify", { ...good, M: good.M + 1n });
  await rejects("eddsa_verify", { ...good, S: good.S + JUBJUB.order }); // same point, S >= order
  await rejects("eddsa_verify", { ...good, R8y: (good.R8y + 1n) % R });
  const other = S.eddsa.prv2pub(Buffer.from("22".repeat(32), "hex"));
  await rejects("eddsa_verify", { ...good, Ax: other[0], Ay: other[1] });
  await rejects("eddsa_verify", { ...good, Ax: 0n, Ay: 1n }); // identity key
});
