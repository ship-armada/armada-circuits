# BLS12-381 Primitives (demo)

*Specification for Armada's BLS12-381 demo pool (armada-poc#674, milestone M1). Branch `feature/bls12-381` only; not for `main`.*

> **UNSAFE demo parameters.** Nothing here is audited. The pool uses a dev trusted setup and must never hold real funds.

This document is the single source of truth for every curve- and field-level value the BLS12-381 circuits, contracts and SDK share. It pins:
- the reference implementation (`bls/js`);
- an independent second implementation (`bls/py`);
- known-answer vectors (`bls/vectors/bls-vectors.json`).

Run `npm run test:bls`: the JS tests regenerate the parameters and vectors, and the Python implementation recomputes every value.

Each primitive keeps today's BN254 construction (circomlib / Railgun engine semantics). Only the field, the embedded curve and the explicitly listed choices change (§10).

---

## 1. Field

All circuit values are elements of the BLS12-381 scalar field:

`r = 52435875175126190479447740508185965837690552500527637822603658699938581184513` (≈ 2^254.86)

Every field-valued input must be **canonical** (`0 <= x < r`). Implementations reject non-canonical values rather than reducing them. The only explicit reductions are the hashes into the field listed below (`ZERO_VALUE`, bound params, nullifying-key preimage).

## 2. Poseidon

**Sponge.** circomlib semantics:
- `hash(x_1..x_n) = perm([0, x_1, ..., x_n])[0]` for 1 ≤ n ≤ 16, state width `t = n + 1`.
- Each round: add the round constants, apply the S-box `x^5` (all cells in full rounds, cell 0 in partial rounds), then multiply by the MDS matrix: `s'_i = Σ_j M[i][j]·s_j`.
- R_F = 8 full rounds (4 before the partial rounds, 4 after).

**Parameters** (`bls/params/poseidon-bls12-381.json`, written by `bls/scripts/gen-poseidon-params.js`):
- Round constants and MDS come from the hadeshash Grain LFSR, seeded with (GF(p), x^α, n = 255, t, R_F, R_P):
  - constants are 255-bit draws, rejected if ≥ r;
  - the MDS is the Cauchy matrix `1/(x_i + y_j)` from the next 2t draws, reduced mod r.
- R_P comes from hadeshash `calc_round_numbers.py` (128-bit security, x^5, security margin), rounded up to a multiple of t (circomlib's convention).

| t | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R_P | 56 | 57 | 56 | 60 | 60 | 63 | 64 | 63 | 60 | 66 | 60 | 65 | 70 | 60 | 64 | 68 |

These happen to equal circomlib's BN254 values.

**Widths used by Armada:**
- t = 2: nullifying key
- t = 3: note public key, nullifier, Merkle node
- t = 4: commitment, master public key
- t = 6: EdDSA challenge
- t = 2+N+M+1: spend message, so 5…15 across the 19 shapes

**Anchors:**
- The generator reproduces circomlibjs's BN254 constants and MDS for all 16 widths, and circomlibjs's hash outputs.
- It reproduces the hadeshash reference permutation files `poseidonperm_x5_255_{3,5}` (BLS12-381) and `_254_{3,5}` (BN254) exactly (`bls/fixtures/hadeshash/`).

**Limitation:** the reference script also runs subspace-trail checks (`algorithm_1..3`, Sage) on each MDS candidate and resamples on failure. Those checks are not ported; the first candidate is accepted. It matched the reference for BLS12-381 t = 3 and 5 and every circomlib BN254 width, but is unchecked for the other BLS12-381 widths. TODO before any production use.

## 3. Jubjub

Twisted Edwards curve `a·x² + y² = 1 + d·x²·y²` over F_r (Zcash Sapling's embedded curve):
- `a = r − 1` (= −1)
- `d = −10240/10241 mod r = 19257038036680949359750312669786877991949435402254120286184196891950884077233`
- prime subgroup order `ℓ = 6554484396890773809930967563523245729705921265872317281365359162392183254199`; cofactor 8
- `Base8 = 8·G`, where G is the `@noble/curves` jubjub base point. The Python implementation recomputes Base8 from G.
  - `x = 52363696936650001301287582521711853146588465673974699354184720335305084401224`
  - `y = 12024993157431732930272824407495979791132374572895036891122288541794509830761`

**Packing** (circomlib `packPoint` format): 32 bytes, `y` little-endian, with bit 255 set when `x > (r−1)/2`.

**Unpacking** rejects `y ≥ r`, points with no matching x, and a set sign bit when x = 0. Of the two roots, it returns the one at most (r−1)/2 when the sign bit is clear.

## 4. EdDSA-Poseidon (spend authorization)

circomlibjs `signPoseidon` / `verifyPoseidon` semantics on Jubjub, with **BLAKE2b-512** in place of BLAKE-512 (§10).

Signing, with private key `prv` (32 bytes):
1. `h = BLAKE2b-512(prv)`.
2. Prune `h[0..32]`: clear the low 3 bits of byte 0, clear bit 7 of byte 31, set bit 6 of byte 31. Read it little-endian as `s`.
3. Public key `A = (s >> 3)·Base8`.
4. To sign a field element `msg`: `r = LE(BLAKE2b-512(h[32..64] ‖ LE32(msg))) mod ℓ`, `R8 = r·Base8`, `hm = Poseidon(R8.x, R8.y, A.x, A.y, msg)`, `S = (r + hm·s) mod ℓ`.

Verification accepts if and only if:
- `R8` and `A` are on the curve;
- `S < ℓ`;
- `S·Base8 = R8 + (8·hm)·A`.

**Anchor:** the same generic code, with BabyJubJub, BLAKE-512 and BN254 Poseidon, reproduces circomlibjs signatures and public keys exactly.

## 5. Keys

- **Seed:** BIP39 seed (PBKDF2-HMAC-SHA512, 2048 iterations, salt `"mnemonic" ‖ password`, NFKD).
- **Master node:** `I = HMAC-SHA512(key = "jubjub seed", seed)`, giving `chainKey = I[0..32]` and `chainCode = I[32..64]`. Today's engine uses `"babyjubjub seed"`; the new domain keeps BLS keys from ever matching BN254 ones.
- **Hardened child `i`:** `I = HMAC-SHA512(chainCode, 0x00 ‖ chainKey ‖ BE32(i + 2^31))`.
- **Paths** (unchanged from today):
  - spending: `m/44'/1984'/0'/0'/index'`; its 32-byte chain key is the EdDSA private key.
  - viewing: `m/420'/1984'/0'/0'/index'`; its chain key stays an ed25519 viewing key (not curve-specific).
- **Derived values:**
  - `nullifyingKey = Poseidon(BE(viewingPrivateKey) mod r)`. The reduction is explicit here.
  - `masterPublicKey = Poseidon(A.x, A.y, nullifyingKey)`. The 0zk address carries this value, so every address differs from its BN254 counterpart.

## 6. Notes

- **Note public key:** `npk = Poseidon(masterPublicKey, random)`, where `random` is the note's 16-byte randomness as an integer.
- **Commitment:** `commitment = Poseidon(npk, tokenHash, value)`, with `value < 2^120`.
- **Token hash (ERC20):** `tokenHash` is the 20-byte address as an integer.
- **Nullifier:** `nullifier = Poseidon(nullifyingKey, leafIndex)`.

## 7. Merkle tree

- Depth 16, binary.
- Node: `Poseidon(left, right)`.
- `ZERO_VALUE = keccak256("Railgun") mod r = 15280111851394372073240240426903849489493855120220951262838204562975454109694`.
- Level-k zero: `z_0 = ZERO_VALUE`, `z_{k+1} = Poseidon(z_k, z_k)`.
- Empty root: `z_16 = 27662565091611032673427414729247404214396337045321667972233349889869667116675`.
- Path rule (as `src/lib/merkle.circom`): bit k of the leaf index set means the current node is the right child at level k.

## 8. Transaction

- **Bound params:** `boundParamsHash = keccak256(abi.encode(boundParams)) mod r`. The ABI encoding is unchanged.
- **Spend message:** `msg = Poseidon(merkleRoot, boundParamsHash, nullifiers..., commitmentsOut...)`. That's 2+N+M ≤ 16 inputs; 14 for 8×4.
- **Transact(N, M) public inputs, in order:** `[merkleRoot, boundParamsHash, nullifiers[N], commitmentsOut[M]]`.
- **Private inputs:** unchanged from today (`token`, `publicKey[2]`, `signature[3]` = (R8.x, R8.y, S), `nullifyingKey`, `randomIn`, `valueIn`, `pathElements[16N]`, `leavesIndices`, `npkOut`, `valueOut`).
- `bls-vectors.json` → `transact` holds complete witnesses for 1×2, 2×2, 2×3 and 8×4. The Python check verifies every relation the circuit constrains.

## 9. Proof wire format (EIP-2537)

- **Fp element:** 64 bytes big-endian (16 zero bytes, then 48 value bytes), carried as a `(hi, lo)` pair of uint256.
- **G1 point:** `(x, y)`, 128 bytes.
- **G2 point:** Fp2 elements in c0 ‖ c1 order (snarkjs's `[c0, c1]` order; **no BN254-style swap**), 256 bytes.
- **Proof:** `A (G1) ‖ B (G2) ‖ C (G1)` = 512 bytes.
- **Verifying key:** stores −β, −γ and −δ, so the verifier checks `e(A,B)·e(α,−β)·e(vk_x,−γ)·e(C,−δ) = 1` with no on-chain field arithmetic.
- **Public inputs:** must be `< r` (G1MSM does not reduce scalars).

## 10. Changes from the BN254 construction

| Item | BN254 (today) | BLS12-381 (this spec) | Why |
|---|---|---|---|
| Field | BN254 r | BLS12-381 r | Proof-system curve |
| Poseidon constants | circomlib BN254 | Same generator, n = 255, BLS12-381 r | Field-specific |
| Embedded curve | BabyJubJub | Jubjub | Must be defined over the circuit's field |
| EdDSA hash | BLAKE-512 | BLAKE2b-512 | Standard, in `hashlib`/`@noble/hashes`, same as Zcash RedJubjub and ZF FROST(Jubjub). Used off-circuit only |
| BIP32 HMAC domain | `"babyjubjub seed"` | `"jubjub seed"` | Domain separation |
| Nullifying-key preimage | viewing key as integer | viewing key mod r (explicit) | No silent reduction |
| `ZERO_VALUE` | keccak("Railgun") mod BN254 r | keccak("Railgun") mod BLS12-381 r | Field-specific |
| Proof encoding | EIP-197, G2 c1‖c0 | EIP-2537, G2 c0‖c1, 512 B | Precompiles |

## 11. Verification evidence

**`node --test tests/bls/*.test.js`:**
- generator anchors (hadeshash and circomlib);
- Poseidon vs circomlibjs;
- Jubjub vs `@noble/curves`;
- generic EdDSA vs circomlibjs;
- a BN254 replay of a captured on-chain transfer (note keys, commitments, nullifier, Merkle root, signature, public signals) through the same primitives;
- byte-for-byte regeneration of the parameter and vector files.

**`bls/py`:**
- independent Python implementation (own Grain/Poseidon, Jubjub, EdDSA, Keccak);
- recomputes the parameter file, both sets of anchors and every vector;
- checks every circuit relation for each transact scenario;
- rejects tampered vectors.

## 12. Open items

- [ ] Port or run the MDS subspace-trail checks for the BLS12-381 widths (§2).
- [x] Circuit templates for Jubjub and the 255-bit field (M2) checked against `bls-vectors.json` (§13).

## 13. Circuits (M2)

`src/lib/bls/` replaces every circomlib include. `Transact` and `MerkleTreeProof` change only their includes (and two comments). The build uses `circom --prime bls12381 --O1`.

| File | Contents | Notes |
|---|---|---|
| `poseidon.circom` | `Poseidon(nInputs)` | State held as linear combinations; signals only at S-boxes (x², x⁴, x⁵: 3 constraints per S-box). Constants are generated from `bls/params` into `poseidon_constants.circom` by `bls/scripts/gen-circom-poseidon-constants.js` |
| `bitify.circom` | `Num2Bits`, `Bits2Num`, `GreaterThanConstBits`, `AliasCheck`, `Num2Bits_strict`, `Bits2Num_strict` | 255-bit field. The constant comparison is a plain MSB-first scan (1 constraint per bit) in place of circomlib's 254-bit `CompConstant` |
| `comparators.circom` | `IsZero`, `IsEqual`, `ForceEqualIfEnabled` | Field-agnostic |
| `jubjub.circom` | `JubjubAdd`, `JubjubDbl`, `JubjubCheck`, `JubjubMulFix(n, BASE)`, `JubjubMulAny(n)` | Complete twisted-Edwards addition (a = −1 square, d non-square), so no exceptional cases. Double-and-add, with fixed-base doublings precomputed at compile time |
| `eddsaposeidon.circom` | `EdDSAPoseidonVerifier` | §4. S < ℓ via `Num2Bits(252)` + `GreaterThanConstBits`; R8 and A constrained on-curve (circomlib does not); 8A ≠ identity; strict 255-bit hm |

**Constraint counts** (`node bls/scripts/r1cs-counts.js`; circom 2.2.3, `--O1`):

| Shape | 1×1 | 1×2 | 1×3 | 2×1 | 2×2 | 2×3 | 3×1 | 3×2 | 3×3 | 4×1 |
|---|---|---|---|---|---|---|---|---|---|---|
| BLS12-381 | 12,731 | 13,141 | 13,559 | 17,582 | 18,001 | 18,413 | 22,443 | 22,856 | 23,262 | 27,300 |
| BN254 (`main`) | 20,250 | 21,076 | 21,934 | 30,449 | 31,308 | 32,148 | 40,682 | 41,523 | 42,339 | 50,899 |

| Shape | 4×2 | 4×3 | 5×1 | 5×2 | 6×1 | 6×2 | 7×1 | 8×1 | 8×4 |
|---|---|---|---|---|---|---|---|---|---|
| BLS12-381 | 27,707 | 28,107 | 32,153 | 32,554 | 37,002 | 37,430 | 41,880 | 46,724 | 47,952 |
| BN254 (`main`) | 51,716 | 52,502 | 61,094 | 61,881 | 71,261 | 72,177 | 81,559 | 91,679 | 94,155 |

**The roughly 2× difference is not the curve.** circomlib's Poseidon materialises its MDS outputs as signals. Under `--O1` those linear constraints stay: `Poseidon(2)` is 243 non-linear + 274 linear under `--O1`, and 240 under `--O2`. The BLS template is 240 + 3 under `--O1`.
- EdDSA: circomlib's BabyJubJub verifier is 7,383 + 703 (`--O1`, BN254). The Jubjub verifier here is 6,441 + 517, so the simpler double-and-add costs nothing overall.
- **Benchmarks (M7) must compare like for like:** BN254 compiled with `--O2`, or with this repo's Poseidon template. Comparing against today's `--O1` BN254 artifacts would overstate BLS12-381's advantage.

**Tests:**
- `tests/bls/circuits.test.js`:
  - every template against the JS reference (Poseidon for all 16 widths, Jubjub add/double/fixed-base/variable-base, strict-bit aliasing);
  - EdDSA accepts every valid vector and rejects message, S + ℓ, off-curve R8, wrong key and identity key.
- `tests/bls/transact-circuit.test.js`:
  - the 1×2, 2×2, 2×3 and 8×4 vector witnesses satisfy the compiled circuits and produce the expected public signals;
  - each tampered witness is re-signed and re-committed so it fails *only* at the targeted constraint, and the test asserts the failing template and line: balance, distinct inputs (double spend), nullifier, Merkle membership, output commitment, a 2^120 output balanced by a wrapped value, S + ℓ, wrong signer.
- `tests/bls/prove.test.js`: Groth16 prove and verify for the same four shapes with the dev zkeys, and rejection of altered public signals.

**circomspect findings accepted:**
- `<--` in `Num2Bits*`, `IsZero` and `JubjubAdd`: each is constrained immediately after.
- Division in `JubjubAdd`: the denominators `1 ± d·τ` are non-zero for on-curve inputs. Every `JubjubAdd` input is either a constant multiple of Base8, a doubling of an on-curve-checked point, or an on-curve-checked signal.
- `Num2Bits` aliasing: used only with n ≤ 252 (values below 2^254 < r are unique). `Bits2Num` is used only inside `Bits2Num_strict`.

**Dev setup:**
- `scripts/setup-dev.sh` (BLS12-381) reuses the M0 2^17 powers of tau: single random contribution, UNSAFE, sha256 `e4d648b544e70d0c203e7e3631b61393b8f0f008ff77c351e01c3d7eb2ca06ed`, verified with `snarkjs powersoftau verify`.
- Release artifacts are non-reproducible. The release tarball and `SHA256SUMS` are canonical, as with `v0.1.0-dev`.

**Release `v0.1.0-bls-dev`** (GitHub pre-release, UNSAFE):
- Built by `scripts/package-release.sh v0.1.0-bls-dev` with the same layout as `v0.1.0-dev`: per shape `main_NxM_js/main_NxM.wasm`, `final.zkey`, `vkey.json` and `main_NxM.r1cs`.
- `armada-circuits-v0.1.0-bls-dev.tgz` (453 MB): sha256 `ca17925938f7f011628abef573b2d210c52601e2b7797a58b3d8fe747ce0cc08`.
- `SHA256SUMS`: sha256 `0aac7c7971031e0cbb4188ce702d2a25e17b8c517451ddb4631fb47ead81493b`.
- zkeys range from 15 MB (1×1) to 81 MB (8×4).

**First proving-time read** (snarkjs 0.7.6 `groth16.fullProve` in Node 22, Apple M3 8 GB, 3 runs). M7 does the full benchmark.

| Shape | 1×2 | 2×2 | 2×3 | 8×4 |
|---|---|---|---|---|
| Prove time | 1.5–2.0 s | 2.3–2.6 s | 2.5 s | 5.9–6.3 s |
| Peak memory | 0.52 GB | 0.57 GB | 0.57 GB | 0.69 GB |
