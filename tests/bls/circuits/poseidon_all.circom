pragma circom 2.0.0;

// Test harness: Poseidon(n) for every n = 1..16 on a flat input array (1+2+...+16 = 136 inputs).
include "../../../src/lib/bls/poseidon.circom";

template PoseidonAll() {
    signal input x[136];
    signal output out[16];
    component h[16];
    var off = 0;
    for (var n = 1; n <= 16; n++) {
        h[n - 1] = Poseidon(n);
        for (var i = 0; i < n; i++) {
            h[n - 1].inputs[i] <== x[off + i];
        }
        out[n - 1] <== h[n - 1].out;
        off += n;
    }
}

component main = PoseidonAll();
