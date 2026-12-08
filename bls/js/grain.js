// ABOUTME: Grain LFSR in self-shrinking mode, as used by the Poseidon reference parameter generator.
// ABOUTME: Bit-for-bit port of grain_sr_generator / grain_random_bits in hadeshash generate_parameters_grain.sage.
"use strict";

const toBits = (value, width) => value.toString(2).padStart(width, "0").split("").map(Number);

class Grain {
  /**
   * @param {number} field 1 for GF(p)
   * @param {number} sbox 0 for x^alpha
   * @param {number} n field size in bits
   * @param {number} t state width
   * @param {number} RF full rounds
   * @param {number} RP partial rounds
   */
  constructor(field, sbox, n, t, RF, RP) {
    this.state = [
      ...toBits(field, 2), ...toBits(sbox, 4), ...toBits(n, 12), ...toBits(t, 12),
      ...toBits(RF, 10), ...toBits(RP, 10), ...new Array(30).fill(1),
    ];
    if (this.state.length !== 80) throw new Error("Grain init sequence must be 80 bits");
    for (let i = 0; i < 160; i++) this.step();
  }

  step() {
    const s = this.state;
    const bit = s[62] ^ s[51] ^ s[38] ^ s[23] ^ s[13] ^ s[0];
    s.shift();
    s.push(bit);
    return bit;
  }

  /** Self-shrinking output: draw pairs, keep the second bit when the first is 1. */
  nextBit() {
    let bit = this.step();
    while (bit === 0) {
      this.step();
      bit = this.step();
    }
    return this.step();
  }

  /** n output bits interpreted most-significant first. */
  randomBits(n) {
    let v = 0n;
    for (let i = 0; i < n; i++) v = (v << 1n) | BigInt(this.nextBit());
    return v;
  }
}

module.exports = { Grain };
