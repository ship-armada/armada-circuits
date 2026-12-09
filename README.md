# Armada Circuits

Custom zero-knowledge circuits for the Armada privacy pool.

## Status

**Phase 2 — Circuit Implementation ✅ COMPILED (1x2 shape)**

Circuit sources are written and compiling. Reference vectors captured. Dev trusted setup in progress.

### Milestones
- [x] Phase 0: Specification & Design
- [x] Phase 1: Reference vector capture (shield + transfer-1x2)
- [x] Phase 2: Circuit implementation — Transact.circomp compiled (1x2 shape, ~20k constraints)
- [ ] Phase 2b: Dev trusted setup + differential test against captured vectors
- [ ] Phase 3: All circuit shapes compiled + integrated

## Architecture

- `src/lib/` — reusable Circom primitives (MerkleTreeProof)
- `src/operations/` — operation-specific circuits parameterized by `(N, M)`
- `src/main/` — entry points (one per circuit shape)
- `docs/` — formal specifications and test vectors
- `scripts/` — deterministic compilation and trusted-setup helpers
- `tests/` — differential and negative tests

## Dependencies

- **circomlib** (GPL-3.0) — Poseidon, EdDSA, BabyJubJub, comparators primitives
- **circom** compiler v2.2.3 (GPL-3.0 build tool)
- **snarkjs** v0.7.6 (GPL-3.0 build tool)

## Proving System

- **Curve**: BN254 (`main`). On branch `feature/bls12-381` the circuits compile for **BLS12-381** instead (see below).
- **Protocol**: Groth16
- **Hash**: Poseidon
- **Tree**: binary Merkle tree, depth 16
- **Authorization**: EdDSA over BabyJubJub (`main`); EdDSA over Jubjub on `feature/bls12-381`

## Circuit Shapes

| Nullifiers | Commitments | Operation |
|------------|-------------|-----------|
| 1 | 2 | Shield |
| 1 | 1 | Cross-contract adapt (lend/redeem) |
| 2 | 2 | Simple transfer |
| 2 | 3 | Transfer with change |
| N | 1 | Consolidation unshield |
| 8 | 4 | Medium consolidation / multi-recipient |

See `docs/SPEC.md` for the full matrix and public-input layout.

## Build

```bash
npm install
npm run compile       # compile all circuit shapes
npm run setup:dev     # generate dev ptau + zkey (unsafe — testing only)
npm run test          # run differential + negative tests (needs compile + setup:dev)
```

## BLS12-381 demo (branch `feature/bls12-381` only)

A demo port to Groth16 over BLS12-381 with Jubjub (armada-poc#674). UNSAFE demo parameters; not for `main`.
- Spec: [`docs/BLS_PRIMITIVES.md`](docs/BLS_PRIMITIVES.md) (primitives in sections 1-12, circuits in section 13)
- Circuit library: `src/lib/bls/` (Poseidon, bitify, comparators, Jubjub, EdDSA); `Transact` and `MerkleTreeProof` include it instead of circomlib
- `npm run compile` builds with `--prime bls12381`; `npm run setup:dev` runs a BLS12-381 dev setup
- Reference implementation: `bls/js`; independent Python check: `bls/py`
- Parameters: `bls/params/`; known-answer vectors: `bls/vectors/bls-vectors.json`
- `npm run test:bls` runs both implementations plus the template tests (needs circom and Python 3, no full build)
- `npm test` additionally runs the compiled Transact circuits and Groth16 prove/verify (needs compile + setup:dev)

## Security

This repo contains production-intent circuit sources. All changes require review, differential testing against reference test vectors, and formal/static analysis before any artifact is used on mainnet.
