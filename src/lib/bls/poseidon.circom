pragma circom 2.0.0;

// ABOUTME: Poseidon hash over the BLS12-381 scalar field with circomlib's interface (Poseidon(nInputs), inputs[], out).
// ABOUTME: State is kept as linear combinations; only S-box inputs/outputs are signals (3 constraints per S-box).

/*
 * Semantics (docs/BLS_PRIMITIVES.md section 2): out = perm([0, inputs...])[0], R_F = 8, x^5 S-box,
 * per-width R_P, round constants and MDS from bls/params/poseidon-bls12-381.json via the generated
 * poseidon_constants.circom. Each round: add constants, S-box (all cells in full rounds, cell 0 in
 * partial rounds), then state'[i] = sum_j M[i][j] * state[j].
 *
 * The MDS layer is linear, so it is folded into the expressions that feed the next S-box instead of
 * materialising a signal per cell per round.
 */

include "poseidon_constants.circom";

template Poseidon(nInputs) {
    signal input inputs[nInputs];
    signal output out;

    var t = nInputs + 1;
    var nRoundsF = 8;
    var nRoundsP = POSEIDON_N_ROUNDS_P(t);
    var C[t * (nRoundsF + nRoundsP)] = POSEIDON_C(t);
    var M[t][t] = POSEIDON_M(t);

    var nSbox = t * nRoundsF + nRoundsP;
    signal sq[nSbox];
    signal q4[nSbox];
    signal s5[nSbox];

    var state[t];
    state[0] = 0;
    for (var i = 0; i < nInputs; i++) {
        state[i + 1] = inputs[i];
    }

    var k = 0;
    for (var r = 0; r < nRoundsF + nRoundsP; r++) {
        for (var i = 0; i < t; i++) {
            state[i] = state[i] + C[r * t + i];
        }
        var full = (r < nRoundsF \ 2) || (r >= nRoundsF \ 2 + nRoundsP);
        for (var i = 0; i < t; i++) {
            if (i == 0 || full) {
                sq[k] <== state[i] * state[i];
                q4[k] <== sq[k] * sq[k];
                s5[k] <== q4[k] * state[i];
                state[i] = s5[k];
                k++;
            }
        }
        var mixed[t];
        for (var i = 0; i < t; i++) {
            mixed[i] = 0;
            for (var j = 0; j < t; j++) {
                mixed[i] += M[i][j] * state[j];
            }
        }
        for (var i = 0; i < t; i++) {
            state[i] = mixed[i];
        }
    }

    out <== state[0];
}
