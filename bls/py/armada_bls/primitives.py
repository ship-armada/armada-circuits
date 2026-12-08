# ABOUTME: Keys (BIP39/BIP32-style with the "jubjub seed" domain), notes, nullifiers, Merkle tree and witness values.
# ABOUTME: Mirrors docs/BLS_PRIMITIVES.md; independent of bls/js.
import hashlib
import hmac
import unicodedata

from . import eddsa, jubjub
from .field import R
from .keccak import keccak256
from .poseidon import Poseidon

DEPTH = 16
H = Poseidon(R)
ZERO_VALUE = int.from_bytes(keccak256(b"Railgun"), "big") % R


def mnemonic_to_seed(mnemonic: str, password: str = "") -> bytes:
    m = unicodedata.normalize("NFKD", mnemonic).encode()
    salt = ("mnemonic" + unicodedata.normalize("NFKD", password)).encode()
    return hashlib.pbkdf2_hmac("sha512", m, salt, 2048, 64)


def _node(seed: bytes, path):
    i = hmac.new(b"jubjub seed", seed, hashlib.sha512).digest()
    key, code = i[:32], i[32:]
    for idx in path:
        i = hmac.new(code, b"\x00" + key + (idx + 0x80000000).to_bytes(4, "big"), hashlib.sha512).digest()
        key, code = i[:32], i[32:]
    return key


def derive_keys(seed: bytes, index: int = 0):
    spend = _node(seed, [44, 1984, 0, 0, index])
    view = _node(seed, [420, 1984, 0, 0, index])
    pub = eddsa.prv2pub(spend)
    nk = H([int.from_bytes(view, "big") % R])
    return {
        "spendingPrivateKey": spend.hex(),
        "spendingPublicKey": pub,
        "viewingPrivateKey": view.hex(),
        "nullifyingKey": nk,
        "masterPublicKey": H([pub[0], pub[1], nk]),
    }


def note_public_key(mpk, random):
    return H([mpk, random])


def commitment(npk, token_hash, value):
    if not 0 <= value < 1 << 120:
        raise ValueError("value must fit in 120 bits")
    return H([npk, token_hash, value])


def nullifier(nk, leaf_index):
    return H([nk, leaf_index])


def zeros():
    z = [ZERO_VALUE]
    for _ in range(DEPTH):
        z.append(H([z[-1], z[-1]]))
    return z


def _levels(leaves):
    z = zeros()
    lv = [list(leaves)]
    for d in range(DEPTH):
        cur = lv[-1]
        lv.append([H([cur[i], cur[i + 1] if i + 1 < len(cur) else z[d]]) for i in range(0, len(cur), 2)])
    return lv


def merkle_root(leaves):
    return zeros()[DEPTH] if not leaves else _levels(leaves)[DEPTH][0]


def merkle_path(leaves, index):
    z, lv, out = zeros(), _levels(leaves), []
    for d in range(DEPTH):
        sib = index ^ 1
        out.append(lv[d][sib] if sib < len(lv[d]) else z[d])
        index >>= 1
    return out


def root_from_path(leaf, path, index):
    h = leaf
    for d in range(DEPTH):
        h = H([path[d], h]) if (index >> d) & 1 else H([h, path[d]])
    return h


def bound_params_hash(data: bytes):
    return int.from_bytes(keccak256(data), "big") % R


def spend_message(root, bp, nullifiers, commitments):
    return H([root, bp] + list(nullifiers) + list(commitments))
