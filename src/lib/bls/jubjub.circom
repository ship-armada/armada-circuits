pragma circom 2.0.0;

// ABOUTME: Jubjub (a = -1 twisted Edwards over BLS12-381 Fr) point addition, doubling, curve check and
// ABOUTME: scalar multiplication by fixed and variable bases, using the complete addition law throughout.

/*
 * Parameters: docs/BLS_PRIMITIVES.md section 3. d is a non-square and a = -1 is a square in F_r, so the
 * twisted-Edwards addition law is complete for points on the curve: no exceptional cases, no
 * Montgomery-form windows. Scalar multiplication is plain double-and-add (more constraints than
 * circomlib's windowed BabyJubJub code, but each step is the same audited addition).
 */

function JUBJUB_D() {
    return 19257038036680949359750312669786877991949435402254120286184196891950884077233;
}

/// Base8 = 8 * G (prime-order subgroup generator).
function JUBJUB_BASE8() {
    return [
        52363696936650001301287582521711853146588465673974699354184720335305084401224,
        12024993157431732930272824407495979791132374572895036891122288541794509830761
    ];
}

/// Prime subgroup order minus one (largest valid EdDSA S).
function JUBJUB_ORDER_MINUS_1() {
    return 6554484396890773809930967563523245729705921265872317281365359162392183254198;
}

/// Compile-time point addition (field arithmetic on known values), used to precompute fixed-base tables.
function jubjub_add_const(x1, y1, x2, y2) {
    var a = -1;
    var d = JUBJUB_D();
    var tau = d * x1 * x2 * y1 * y2;
    return [(x1 * y2 + y1 * x2) / (1 + tau), (y1 * y2 - a * x1 * x2) / (1 - tau)];
}

template JubjubAdd() {
    signal input x1;
    signal input y1;
    signal input x2;
    signal input y2;
    signal output xout;
    signal output yout;

    signal beta;
    signal gamma;
    signal delta;
    signal tau;

    var a = -1;
    var d = JUBJUB_D();

    beta <== x1 * y2;
    gamma <== y1 * x2;
    delta <== (-a * x1 + y1) * (x2 + y2);
    tau <== beta * gamma;

    xout <-- (beta + gamma) / (1 + d * tau);
    (1 + d * tau) * xout === (beta + gamma);

    yout <-- (delta + a * beta - gamma) / (1 - d * tau);
    (1 - d * tau) * yout === (delta + a * beta - gamma);
}

template JubjubDbl() {
    signal input x;
    signal input y;
    signal output xout;
    signal output yout;
    component add = JubjubAdd();
    add.x1 <== x;
    add.y1 <== y;
    add.x2 <== x;
    add.y2 <== y;
    xout <== add.xout;
    yout <== add.yout;
}

/// Constrains (x, y) to lie on Jubjub when enabled == 1.
template JubjubCheck() {
    signal input enabled;
    signal input x;
    signal input y;
    signal x2;
    signal y2;
    signal x2y2;
    var a = -1;
    var d = JUBJUB_D();
    x2 <== x * x;
    y2 <== y * y;
    x2y2 <== x2 * y2;
    (a * x2 + y2 - 1 - d * x2y2) * enabled === 0;
}

/// out = sum_i e[i] * 2^i * BASE (e[] boolean, constrained by the caller). BASE must be on the curve.
template JubjubMulFix(n, BASE) {
    signal input e[n];
    signal output out[2];

    var px = BASE[0];
    var py = BASE[1];
    component adds[n];
    var accX = 0;
    var accY = 1;
    for (var i = 0; i < n; i++) {
        // Selected addend is either 2^i * BASE or the identity (0, 1): linear in e[i].
        adds[i] = JubjubAdd();
        adds[i].x1 <== accX;
        adds[i].y1 <== accY;
        adds[i].x2 <== e[i] * px;
        adds[i].y2 <== 1 + e[i] * (py - 1);
        accX = adds[i].xout;
        accY = adds[i].yout;
        var nxt[2] = jubjub_add_const(px, py, px, py);
        px = nxt[0];
        py = nxt[1];
    }
    out[0] <== accX;
    out[1] <== accY;
}

/// out = sum_i e[i] * 2^i * p (e[] boolean, constrained by the caller). p must be on the curve.
template JubjubMulAny(n) {
    signal input e[n];
    signal input p[2];
    signal output out[2];

    component adds[n];
    component dbls[n - 1];
    signal selX[n];
    signal selY[n];
    var accX = 0;
    var accY = 1;
    var qX = p[0];
    var qY = p[1];
    for (var i = 0; i < n; i++) {
        selX[i] <== e[i] * qX;
        selY[i] <== 1 + e[i] * (qY - 1);
        adds[i] = JubjubAdd();
        adds[i].x1 <== accX;
        adds[i].y1 <== accY;
        adds[i].x2 <== selX[i];
        adds[i].y2 <== selY[i];
        accX = adds[i].xout;
        accY = adds[i].yout;
        if (i < n - 1) {
            dbls[i] = JubjubDbl();
            dbls[i].x <== qX;
            dbls[i].y <== qY;
            qX = dbls[i].xout;
            qY = dbls[i].yout;
        }
    }
    out[0] <== accX;
    out[1] <== accY;
}
