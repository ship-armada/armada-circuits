pragma circom 2.0.0;

// ABOUTME: EdDSA-Poseidon signature verification over Jubjub, same interface as circomlib's EdDSAPoseidonVerifier.
// ABOUTME: Checks S < order, R8 and A on the curve, 8A != identity, and S*Base8 == R8 + (8*hm)*A.

/*
 * hm = Poseidon(R8x, R8y, Ax, Ay, M) (docs/BLS_PRIMITIVES.md section 4). Compared with circomlib's
 * BabyJubJub verifier this also constrains R8 and A to the curve (the complete addition law is only
 * meaningful for on-curve inputs) and uses double-and-add scalar multiplication.
 */

include "poseidon.circom";
include "bitify.circom";
include "comparators.circom";
include "jubjub.circom";

template EdDSAPoseidonVerifier() {
    signal input enabled;
    signal input Ax;
    signal input Ay;
    signal input S;
    signal input R8x;
    signal input R8y;
    signal input M;

    // S < subgroup order: 252 bits (order < 2^252) and S <= order - 1.
    component sBits = Num2Bits(252);
    sBits.in <== S;
    component sRange = GreaterThanConstBits(252, JUBJUB_ORDER_MINUS_1());
    for (var i = 0; i < 252; i++) {
        sRange.in[i] <== sBits.out[i];
    }
    sRange.out * enabled === 0;

    component onA = JubjubCheck();
    onA.enabled <== enabled;
    onA.x <== Ax;
    onA.y <== Ay;
    component onR8 = JubjubCheck();
    onR8.enabled <== enabled;
    onR8.x <== R8x;
    onR8.y <== R8y;

    component hash = Poseidon(5);
    hash.inputs[0] <== R8x;
    hash.inputs[1] <== R8y;
    hash.inputs[2] <== Ax;
    hash.inputs[3] <== Ay;
    hash.inputs[4] <== M;
    component hBits = Num2Bits_strict();
    hBits.in <== hash.out;

    // 8A by three doublings: clears the cofactor so the product lands in the prime-order subgroup.
    component dbl1 = JubjubDbl();
    dbl1.x <== Ax;
    dbl1.y <== Ay;
    component dbl2 = JubjubDbl();
    dbl2.x <== dbl1.xout;
    dbl2.y <== dbl1.yout;
    component dbl3 = JubjubDbl();
    dbl3.x <== dbl2.xout;
    dbl3.y <== dbl2.yout;

    // Reject keys whose 8A is the identity (x = 0).
    component isZero = IsZero();
    isZero.in <== dbl3.xout;
    isZero.out * enabled === 0;

    component mulAny = JubjubMulAny(255);
    for (var i = 0; i < 255; i++) {
        mulAny.e[i] <== hBits.out[i];
    }
    mulAny.p[0] <== dbl3.xout;
    mulAny.p[1] <== dbl3.yout;

    component addRight = JubjubAdd();
    addRight.x1 <== R8x;
    addRight.y1 <== R8y;
    addRight.x2 <== mulAny.out[0];
    addRight.y2 <== mulAny.out[1];

    component mulFix = JubjubMulFix(252, JUBJUB_BASE8());
    for (var i = 0; i < 252; i++) {
        mulFix.e[i] <== sBits.out[i];
    }

    component eqX = ForceEqualIfEnabled();
    eqX.enabled <== enabled;
    eqX.in[0] <== mulFix.out[0];
    eqX.in[1] <== addRight.xout;
    component eqY = ForceEqualIfEnabled();
    eqY.enabled <== enabled;
    eqY.in[0] <== mulFix.out[1];
    eqY.in[1] <== addRight.yout;
}
