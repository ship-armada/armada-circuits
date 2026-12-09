// ABOUTME: Proves and verifies the BLS12-381 Transact circuits with snarkjs Groth16 on the M1 witness vectors.
// ABOUTME: Needs `npm run compile && npm run setup:dev` (build/<shape>/final.zkey and vkey.json).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const snarkjs = require("snarkjs");

const BUILD = path.join(__dirname, "../../build");
const vectors = require("../../bls/vectors/bls-vectors.json");

test.after(async () => {
  // snarkjs keeps curve worker threads alive; terminate so the test process can exit.
  if (globalThis.curve_bls12381) await globalThis.curve_bls12381.terminate();
});

for (const sc of vectors.transact) {
  test(`Groth16/BLS12-381 ${sc.shape}: prove, verify, and reject altered public signals`, async () => {
    const dir = path.join(BUILD, sc.shape);
    const wasm = path.join(dir, `main_${sc.shape}_js`, `main_${sc.shape}.wasm`);
    const zkey = path.join(dir, "final.zkey");
    const vkey = JSON.parse(fs.readFileSync(path.join(dir, "vkey.json"), "utf8"));
    assert.equal(vkey.curve, "bls12381");
    assert.equal(vkey.nPublic, sc.publicSignals.length);
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(sc.witness, wasm, zkey);
    assert.equal(proof.curve, "bls12381");
    assert.deepEqual(publicSignals, sc.publicSignals);
    assert.equal(await snarkjs.groth16.verify(vkey, publicSignals, proof), true);
    const altered = publicSignals.slice();
    altered[1] = (BigInt(altered[1]) + 1n).toString();
    assert.equal(await snarkjs.groth16.verify(vkey, altered, proof), false);
  });
}
