pragma circom 2.0.0;

// ABOUTME: Field-agnostic equality helpers (IsZero, IsEqual, ForceEqualIfEnabled) for the BLS12-381 circuits.
// ABOUTME: Same interface as circomlib's comparators (re-implemented; circomlib is GPL-3.0).

template IsZero() {
    signal input in;
    signal output out;
    signal inv;
    inv <-- in != 0 ? 1 / in : 0;
    out <== -in * inv + 1;
    in * out === 0;
}

template IsEqual() {
    signal input in[2];
    signal output out;
    component isz = IsZero();
    isz.in <== in[1] - in[0];
    out <== isz.out;
}

template ForceEqualIfEnabled() {
    signal input enabled;
    signal input in[2];
    (in[1] - in[0]) * enabled === 0;
}
