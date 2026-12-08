# ABOUTME: Jubjub twisted-Edwards arithmetic over the BLS12-381 scalar field, written independently of bls/js.
# ABOUTME: d is derived from its definition (-10240/10241); Base8 is computed as 8 * the Zcash/noble base point.
from .field import R, inv, sqrt

P = R
A = P - 1
D = (-10240 * inv(10241, P)) % P
# Prime subgroup order (Zcash protocol spec, "Jubjub"); cofactor 8.
ORDER = 0x0E7DB4EA6533AFA906673B0101343B00A6682093CCC81082D0970E5ED6F72CB7
COFACTOR = 8
# Base point published with @noble/curves' jubjub (Zcash jubjub generator); Base8 = 8 * G.
G = (0x11DAFE5D23E1218086A365B99FBF3D3BE72F6AFD7D1F72623E6B071492D1122B,
     0x1D523CF1DDAB1A1793132E78C866C0C33E26BA5CC220FED7CC3F870E59D292AA)
IDENTITY = (0, 1)


def on_curve(pt):
    x, y = pt
    if not (0 <= x < P and 0 <= y < P):
        return False
    x2, y2 = x * x % P, y * y % P
    return (A * x2 + y2 - 1 - D * x2 * y2) % P == 0


def add(p1, p2):
    x1, y1 = p1
    x2, y2 = p2
    t = D * x1 * x2 * y1 * y2 % P
    return ((x1 * y2 + y1 * x2) * inv(1 + t, P) % P, (y1 * y2 - A * x1 * x2) * inv(1 - t, P) % P)


def mul(pt, k):
    if k < 0:
        raise ValueError("negative scalar")
    acc, q = IDENTITY, pt
    while k:
        if k & 1:
            acc = add(acc, q)
        q = add(q, q)
        k >>= 1
    return acc


BASE8 = mul(G, 8)


def in_subgroup(pt):
    return on_curve(pt) and mul(pt, ORDER) == IDENTITY


def pack(pt) -> bytes:
    x, y = pt
    b = bytearray(y.to_bytes(32, "little"))
    if x > (P - 1) // 2:
        b[31] |= 0x80
    return bytes(b)


def unpack(data: bytes):
    if len(data) != 32:
        return None
    b = bytearray(data)
    neg = bool(b[31] & 0x80)
    b[31] &= 0x7F
    y = int.from_bytes(b, "little")
    if y >= P:
        return None
    y2 = y * y % P
    den = (A - D * y2) % P
    if den == 0:
        return None
    r = sqrt((1 - y2) * inv(den, P), P)
    if r is None or (r == 0 and neg):
        return None
    return ((P - r) % P if neg else r, y)
