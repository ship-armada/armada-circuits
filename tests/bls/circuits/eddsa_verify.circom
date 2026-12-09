pragma circom 2.0.0;

// Test harness: EdDSA-Poseidon verifier over Jubjub with enabled = 1.
include "../../../src/lib/bls/eddsaposeidon.circom";

component main = EdDSAPoseidonVerifier();
