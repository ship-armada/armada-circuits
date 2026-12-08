# ABOUTME: EdDSA-Poseidon over Jubjub with circomlibjs semantics and BLAKE2b-512 for key expansion and nonces.
# ABOUTME: Independent of bls/js; signature (R8, S) with S < ORDER, verified as S*Base8 == R8 + 8*hm*A.
import hashlib

from . import jubjub


def _h512(data: bytes) -> bytes:
    return hashlib.blake2b(data, digest_size=64).digest()


def _expand(prv: bytes):
    h = bytearray(_h512(prv))
    s = bytearray(h[:32])
    s[0] &= 0xF8
    s[31] &= 0x7F
    s[31] |= 0x40
    return int.from_bytes(s, "little"), bytes(h[32:])


def prv2pub(prv: bytes):
    s, _ = _expand(prv)
    return jubjub.mul(jubjub.BASE8, s >> 3)


def sign(prv: bytes, msg: int, poseidon):
    s, prefix = _expand(prv)
    a = jubjub.mul(jubjub.BASE8, s >> 3)
    r = int.from_bytes(_h512(prefix + msg.to_bytes(32, "little")), "little") % jubjub.ORDER
    r8 = jubjub.mul(jubjub.BASE8, r)
    hm = poseidon([r8[0], r8[1], a[0], a[1], msg])
    return r8, (r + hm * s) % jubjub.ORDER


def verify(msg: int, r8, s: int, a, poseidon) -> bool:
    if not (jubjub.on_curve(r8) and jubjub.on_curve(a)):
        return False
    if not 0 <= s < jubjub.ORDER or not 0 <= msg < jubjub.P:
        return False
    hm = poseidon([r8[0], r8[1], a[0], a[1], msg])
    return jubjub.mul(jubjub.BASE8, s) == jubjub.add(r8, jubjub.mul(a, 8 * hm))
