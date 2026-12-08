# ABOUTME: Poseidon parameter generation (Grain LFSR, Cauchy MDS, round numbers) and the circomlib-style sponge.
# ABOUTME: Ported independently from the hadeshash reference scripts (generate_parameters_grain.sage, calc_round_numbers.py).
from math import ceil, floor, log

from .field import inv

FULL_ROUNDS = 8
ALPHA = 5
SECURITY = 128


class Grain:
    def __init__(self, field, sbox, n, t, rf, rp):
        bits = (format(field, "02b") + format(sbox, "04b") + format(n, "012b") + format(t, "012b")
                + format(rf, "010b") + format(rp, "010b") + "1" * 30)
        assert len(bits) == 80
        self.s = [int(b) for b in bits]
        self.pos = 0  # ring buffer: logical index i is self.s[(self.pos + i) % 80]
        for _ in range(160):
            self._step()

    def _step(self):
        s, o = self.s, self.pos
        bit = s[(o + 62) % 80] ^ s[(o + 51) % 80] ^ s[(o + 38) % 80] ^ s[(o + 23) % 80] ^ s[(o + 13) % 80] ^ s[o]
        s[o] = bit  # overwrite the oldest bit, which becomes the newest
        self.pos = (o + 1) % 80
        return bit

    def bit(self):
        b = self._step()
        while b == 0:
            self._step()
            b = self._step()
        return self._step()

    def bits(self, n):
        v = 0
        for _ in range(n):
            v = (v << 1) | self.bit()
        return v


def _sat(p, t, rf, rp, alpha=ALPHA, m=SECURITY):
    n = ceil(log(p, 2))
    rf1 = 6 if m <= (floor(log(p, 2) - ((alpha - 1) / 2.0))) * (t + 1) else 10
    rf2 = 1 + ceil(log(2, alpha) * min(m, n)) + ceil(log(t, alpha)) - rp
    rf3 = 1 + (log(2, alpha) * min(m / 3.0, log(p, 2) / 2.0)) - rp
    rf4 = t - 1 + min((log(2, alpha) * m) / (t + 1), (log(2, alpha) * log(p, 2)) / 2.0) - rp
    return rf >= max(ceil(rf1), ceil(rf2), ceil(rf3), ceil(rf4))


def round_numbers(p, t):
    """find_FD_round_numbers with S-box cost and security margin (reference quirks preserved)."""
    best_rp = best_rf = 0
    min_cost = float("inf")
    max_cost_rf = 0
    for rp_t in range(1, 500):
        for rf_t in range(4, 100):
            if rf_t % 2 == 0 and _sat(p, t, rf_t, rp_t):
                rf_t += 2
                rp_t = int(ceil(float(rp_t) * 1.075))
                cost = t * rf_t + rp_t
                if cost < min_cost or (cost == min_cost and rf_t < max_cost_rf):
                    best_rp, best_rf, min_cost, max_cost_rf = rp_t, rf_t, cost, rf_t
    return best_rf, best_rp


def partial_rounds_circomlib(p, t):
    """circomlib convention: reference R_P rounded up to a multiple of t."""
    return -(-round_numbers(p, t)[1] // t) * t


def generate(p, t, rf, rp):
    n = p.bit_length()
    g = Grain(1, 0, n, t, rf, rp)
    consts = []
    for _ in range((rf + rp) * t):
        v = g.bits(n)
        while v >= p:
            v = g.bits(n)
        consts.append(v)
    while True:
        lst = [g.bits(n) % p for _ in range(2 * t)]
        while len(set(lst)) != len(lst):
            lst = [g.bits(n) % p for _ in range(2 * t)]
        xs, ys = lst[:t], lst[t:]
        if any((x + y) % p == 0 for x in xs for y in ys):
            continue
        return consts, [[inv(x + y, p) for y in ys] for x in xs]


def permute(p, consts, mds, state, rf=FULL_ROUNDS):
    t = len(state)
    rp = len(consts) // t - rf
    s = list(state)
    for r in range(rf + rp):
        s = [(v + consts[r * t + i]) % p for i, v in enumerate(s)]
        if r < rf // 2 or r >= rf // 2 + rp:
            s = [pow(v, 5, p) for v in s]
        else:
            s[0] = pow(s[0], 5, p)
        s = [sum(m * v for m, v in zip(row, s)) % p for row in mds]
    return s


class Poseidon:
    """hash(inputs) = permutation([0, *inputs])[0], for 1..16 canonical inputs."""

    def __init__(self, p):
        self.p = p
        self._params = {}

    def params(self, t):
        if t not in self._params:
            rp = partial_rounds_circomlib(self.p, t)
            self._params[t] = (rp,) + generate(self.p, t, FULL_ROUNDS, rp)
        return self._params[t]

    def __call__(self, inputs):
        if not 1 <= len(inputs) <= 16:
            raise ValueError("Poseidon takes 1..16 inputs")
        for x in inputs:
            if not 0 <= x < self.p:
                raise ValueError("input is not a canonical field element")
        _, consts, mds = self.params(len(inputs) + 1)
        return permute(self.p, consts, mds, [0] + list(inputs))[0]
