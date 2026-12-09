# BLS12-381 vs BN254 benchmarks (armada-poc#674, M7)

Demo-branch benchmark harnesses. The results and the read-out live in armada-poc's `.claude/PLAN_BLS12_381_DEMO.md` (M7); the raw outputs are in `results/`.

## Layout the scripts expect

Every path is relative to one parent directory (`BENCH_ROOT`) holding:

| Directory | Contents |
|---|---|
| `armada-circuits/` | this repo on `feature/bls12-381`, with `build/` from `scripts/build.sh` (BLS12-381, as shipped, `--O1`) |
| `bn254-dev/build/` | BN254 release `v0.1.0-dev` artifacts (as shipped) |
| `bench-o2/{bn254,bls}/<shape>/` | both curves recompiled with `--O2`, set up from the M0 2^16 ptau files |
| `poc-bls/` | armada-poc worktree on `feature/674-bls12-381-demo` |
| `poc-main/` | armada-poc worktree on `origin/main` (BN254) |
| `armada-sdk/` | armada-sdk on `feature/bls12-381` |

## Proving (desktop native and browser)

```bash
node bls/bench/gen-bn254-witnesses.js         # BN254 witnesses with the same scenario recipe as the BLS vectors
# native: 5 timed runs + 1 warm-up per config and shape, each config/shape in a fresh process
node bls/bench/bench-prove.js '{
  "bn254-as-shipped (O1)":    {"dir": "../bn254-dev/build", "witnesses": "bls/bench/witnesses-bn254.json"},
  "bls12381-as-shipped (O1)": {"dir": "build",              "witnesses": "bls/bench/witnesses-bls.json"},
  "bn254-O2":                 {"dir": "../bench-o2/bn254",  "witnesses": "bls/bench/witnesses-bn254.json"},
  "bls12381-O2":              {"dir": "../bench-o2/bls",    "witnesses": "bls/bench/witnesses-bls.json"}
}' > bls/bench/results/prove-native.json
(cd bls/bench/browser && npm i --no-save puppeteer-core && node run.mjs > ../results/prove-browser.json)  # CHROME_PATH to override
```

## On-chain gas (Foundry)

`gas/` holds two harnesses that are copied into a POC worktree, run there and removed, so the same code measures both curves:

```bash
cd ../poc-main   # or ../poc-bls
forge build --offline
cp ../armada-circuits/bls/bench/gas/gen-verify-gas-fixture.cjs ./_gen.cjs
node _gen.cjs ../bn254-dev/build test-foundry/fixtures/snark/_verify-gas.json   # ../armada-circuits/build on poc-bls
cp ../armada-circuits/bls/bench/gas/*.t.sol test-foundry/
forge test --offline --match-contract 'VerifyGasBench|PoseidonGasBench' -vv
rm _gen.cjs test-foundry/VerifyGasBench.t.sol test-foundry/PoseidonGasBench.t.sol test-foundry/fixtures/snark/_verify-gas.json
```

## Wallet-sync hashing

```bash
cd ../poc-bls   # the stock engine's BN254 Poseidon packages resolve from here
cp ../armada-circuits/bls/bench/sync/poseidon-rate.ts ./_pr.ts
ARMADA_SDK_DIR=../armada-sdk npx tsx _pr.ts; rm _pr.ts
```
