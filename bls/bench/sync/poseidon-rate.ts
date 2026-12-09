// ABOUTME: Wallet-sync hashing benchmark (#674 M7): Poseidon hashes/sec for the SDK branch's BLS12-381 TypeScript Poseidon
// ABOUTME: vs the stock engine's BN254 poseidon-hash-wasm and circomlibjs. See ../README.md for how to run it.
import path from 'node:path';

// Resolved from the POC worktree it runs in (the stock engine's BN254 dependencies live there).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const circom = require('@railgun-community/circomlibjs').poseidon as (a: bigint[]) => bigint;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const wasmMod = require('@railgun-community/poseidon-hash-wasm');

function rate(name: string, f: (a: bigint[]) => bigint, arity: number, n: number): void {
  const inputs = Array.from({ length: n }, (_, i) => Array.from({ length: arity }, (_, j) => BigInt(i * 7 + j + 1)));
  for (let i = 0; i < Math.min(500, n); i++) f(inputs[i]); // warm-up
  const t = process.hrtime.bigint();
  for (const x of inputs) f(x);
  const s = Number(process.hrtime.bigint() - t) / 1e9;
  console.log(JSON.stringify({ name, arity, n, hashesPerSec: Math.round(n / s) }));
}

(async () => {
  const sdkDir = process.env.ARMADA_SDK_DIR;
  if (!sdkDir) throw new Error('set ARMADA_SDK_DIR to an armada-sdk checkout on feature/bls12-381');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { poseidonBls } = require(path.resolve(sdkDir, 'vendor/railgun-engine/src/utils/bls/poseidon'));
  if (typeof wasmMod.default === 'function') await wasmMod.default();
  for (const arity of [2, 3]) {
    rate('bn254-wasm', wasmMod.poseidon, arity, 50_000);
    rate('bn254-circomlibjs', circom, arity, 10_000);
    rate('bls12381-ts', poseidonBls, arity, 10_000);
  }
})();
