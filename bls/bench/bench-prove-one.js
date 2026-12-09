// ABOUTME: Child process for bench-prove.js: proves one shape N times with snarkjs (witness + Groth16) and prints
// ABOUTME: JSON with per-run wall times, the first-run time, and this process's peak RSS. Usage: node bench-prove-one.js <json>
"use strict";
const snarkjs = require("snarkjs");
(async () => {
  const { wasm, zkey, vkey, input, runs } = JSON.parse(process.argv[2]);
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = process.hrtime.bigint();
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    if (i === 0 && !(await snarkjs.groth16.verify(require(vkey), publicSignals, proof))) throw new Error("proof failed to verify");
  }
  process.stdout.write(JSON.stringify({ times, peakRssMb: Math.round(process.resourceUsage().maxRSS / 1024) }) + "\n");
  for (const c of ["curve_bn128", "curve_bls12381"]) if (globalThis[c]) await globalThis[c].terminate();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
