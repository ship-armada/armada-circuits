pragma circom 2.0.0;

// Test harness: Jubjub add, double, on-curve check, fixed-base and variable-base scalar multiplication.
include "../../../src/lib/bls/jubjub.circom";
include "../../../src/lib/bls/bitify.circom";

template JubjubOps() {
    signal input p[2];
    signal input q[2];
    signal input k;          // scalar for both multiplications (< 2^252)
    signal output sum[2];
    signal output dbl[2];
    signal output kBase8[2];
    signal output kP[2];

    component chkP = JubjubCheck();
    chkP.enabled <== 1;
    chkP.x <== p[0];
    chkP.y <== p[1];

    component add = JubjubAdd();
    add.x1 <== p[0];
    add.y1 <== p[1];
    add.x2 <== q[0];
    add.y2 <== q[1];
    sum[0] <== add.xout;
    sum[1] <== add.yout;

    component d = JubjubDbl();
    d.x <== p[0];
    d.y <== p[1];
    dbl[0] <== d.xout;
    dbl[1] <== d.yout;

    component kb = Num2Bits(252);
    kb.in <== k;
    component mf = JubjubMulFix(252, JUBJUB_BASE8());
    component ma = JubjubMulAny(252);
    for (var i = 0; i < 252; i++) {
        mf.e[i] <== kb.out[i];
        ma.e[i] <== kb.out[i];
    }
    ma.p[0] <== p[0];
    ma.p[1] <== p[1];
    kBase8[0] <== mf.out[0];
    kBase8[1] <== mf.out[1];
    kP[0] <== ma.out[0];
    kP[1] <== ma.out[1];
}

component main = JubjubOps();
