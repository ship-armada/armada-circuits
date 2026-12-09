pragma circom 2.0.0;

// Test harness: strict 255-bit decomposition and recomposition (alias checks).
include "../../../src/lib/bls/bitify.circom";

template BitsStrict() {
    signal input x;           // decomposed with Num2Bits_strict
    signal input bits[255];   // recomposed with Bits2Num_strict
    signal output xBits[255];
    signal output recomposed;
    component n2b = Num2Bits_strict();
    n2b.in <== x;
    for (var i = 0; i < 255; i++) {
        xBits[i] <== n2b.out[i];
    }
    component b2n = Bits2Num_strict();
    for (var i = 0; i < 255; i++) {
        b2n.in[i] <== bits[i];
    }
    recomposed <== b2n.out;
}

component main = BitsStrict();
