pragma circom 2.0.0;

// ABOUTME: Bit decomposition for the BLS12-381 scalar field (255-bit elements), including the strict
// ABOUTME: (alias-free) variants and a constant comparison on bit arrays. Replaces circomlib bitify/aliascheck/compconstant.

/*
 * circomlib's AliasCheck / CompConstant / Num2Bits_strict hard-code BN254's 254-bit field. Here the field
 * is 255 bits and the comparison is a plain MSB-first scan (GreaterThanConstBits), one multiplication per bit.
 * Num2Bits / Bits2Num follow circomlib's interface (circomlib is GPL-3.0; these are re-implementations).
 */

/// Field order of BLS12-381 Fr minus one (largest canonical element).
function BLS12_381_FR_MINUS_1() {
    return 52435875175126190479447740508185965837690552500527637822603658699938581184512;
}

/// out[i] is bit i (LSB first) of in. Unique only for n <= 254 (2^254 < r); use Num2Bits_strict for 255 bits.
template Num2Bits(n) {
    signal input in;
    signal output out[n];
    var lc = 0;
    var e2 = 1;
    for (var i = 0; i < n; i++) {
        out[i] <-- (in >> i) & 1;
        out[i] * (out[i] - 1) === 0;
        lc += out[i] * e2;
        e2 = e2 + e2;
    }
    lc === in;
}

template Bits2Num(n) {
    signal input in[n];
    signal output out;
    var lc = 0;
    var e2 = 1;
    for (var i = 0; i < n; i++) {
        lc += in[i] * e2;
        e2 = e2 + e2;
    }
    lc ==> out;
}

/// out = 1 iff the integer with bits in[] (LSB first, each constrained boolean by the caller) is > ct.
/// ct is a compile-time constant with ct < 2^n.
template GreaterThanConstBits(n, ct) {
    signal input in[n];
    signal output out;
    signal prod[n];
    var eq = 1;   // linear: 1 while all higher bits equal ct's
    var gt = 0;   // linear: 1 once a higher bit of in exceeded ct's
    for (var k = 0; k < n; k++) {
        var i = n - 1 - k;
        prod[i] <== eq * in[i];
        if (((ct >> i) & 1) == 1) {
            eq = prod[i];
        } else {
            gt = gt + prod[i];
            eq = eq - prod[i];
        }
    }
    out <== gt;
}

/// Forces the 255 bits in[] to encode a canonical field element (value <= r - 1).
template AliasCheck() {
    signal input in[255];
    component gt = GreaterThanConstBits(255, BLS12_381_FR_MINUS_1());
    for (var i = 0; i < 255; i++) {
        gt.in[i] <== in[i];
    }
    gt.out === 0;
}

/// Unique 255-bit decomposition of any field element.
template Num2Bits_strict() {
    signal input in;
    signal output out[255];
    var lc = 0;
    var e2 = 1;
    for (var i = 0; i < 255; i++) {
        out[i] <-- (in >> i) & 1;
        out[i] * (out[i] - 1) === 0;
        lc += out[i] * e2;
        e2 = e2 + e2;
    }
    lc === in;
    component alias = AliasCheck();
    for (var i = 0; i < 255; i++) {
        alias.in[i] <== out[i];
    }
}

template Bits2Num_strict() {
    signal input in[255];
    signal output out;
    component alias = AliasCheck();
    component b2n = Bits2Num(255);
    for (var i = 0; i < 255; i++) {
        in[i] * (in[i] - 1) === 0;
        alias.in[i] <== in[i];
        b2n.in[i] <== in[i];
    }
    out <== b2n.out;
}
