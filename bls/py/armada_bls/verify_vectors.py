# ABOUTME: Recomputes every value in bls/vectors/bls-vectors.json (and the Poseidon parameter file) independently.
# ABOUTME: Usage: python3 -m armada_bls.verify_vectors <repo-root> (run from bls/py); exits non-zero on the first mismatch.
import json
import os
import sys

from . import eddsa, jubjub, primitives as pr
from .field import BN254, R, is_probable_prime
from .poseidon import FULL_ROUNDS, generate, partial_rounds_circomlib

CHECKS = []


def check(name, got, want):
    if got != want:
        raise AssertionError(f"{name}: got {got!r}, want {want!r}")
    CHECKS.append(name)


def verify_poseidon_params(root):
    params = json.load(open(os.path.join(root, "bls/params/poseidon-bls12-381.json")))
    check("params.p", int(params["p"]), R)
    for t_str, w in params["widths"].items():
        t = int(t_str)
        rp = partial_rounds_circomlib(R, t)
        check(f"params.R_P[t={t}]", w["R_P"], rp)
        consts, mds = generate(R, t, FULL_ROUNDS, rp)
        check(f"params.C[t={t}]", [int(c) for c in w["C"]], consts)
        check(f"params.M[t={t}]", [[int(m) for m in row] for row in w["M"]], mds)


def verify_reference_fixtures(root):
    d = os.path.join(root, "bls/fixtures/hadeshash")
    for name in sorted(os.listdir(d)):
        if not name.endswith(".json"):
            continue
        fx = json.load(open(os.path.join(d, name)))
        p = int(fx["prime"], 16)
        consts, mds = generate(p, fx["t"], fx["R_F"], fx["R_P"])
        check(f"hadeshash {name} constants", consts, [int(c, 16) for c in fx["roundConstants"]])
        check(f"hadeshash {name} mds", mds, [[int(m, 16) for m in row] for row in fx["mds"]])
    circomlib = os.path.join(root, "node_modules/circomlibjs/src/poseidon_constants.json")
    if os.path.exists(circomlib):
        c = json.load(open(circomlib))
        for t in (2, 3, 6, 17):
            consts, mds = generate(BN254, t, 8, partial_rounds_circomlib(BN254, t))
            check(f"circomlib BN254 C[t={t}]", consts, [int(x, 16) for x in c["C"][t - 2]])
            check(f"circomlib BN254 M[t={t}]", mds, [[int(x, 16) for x in row] for row in c["M"][t - 2]])


def verify_curve():
    check("jubjub order is prime", is_probable_prime(jubjub.ORDER), True)
    check("Base8 on curve", jubjub.on_curve(jubjub.BASE8), True)
    check("Base8 in subgroup", jubjub.in_subgroup(jubjub.BASE8), True)
    check("Base8 not identity", jubjub.BASE8 != jubjub.IDENTITY, True)
    check("order-2 point rejected", jubjub.in_subgroup((0, jubjub.P - 1)), False)


def verify_vectors(v):
    H = pr.H
    check("field", int(v["field"]), R)
    for i, e in enumerate(v["poseidon"]):
        check(f"poseidon[{i}]", H([int(x) for x in e["inputs"]]), int(e["output"]))
    for e in v["jubjub"]["packing"]:
        pt = jubjub.mul(jubjub.BASE8, int(e["scalar"]))
        check(f"packing point k={e['scalar']}", [str(c) for c in pt], e["point"])
        check(f"pack k={e['scalar']}", jubjub.pack(pt).hex(), e["packed"])
        check(f"unpack k={e['scalar']}", jubjub.unpack(bytes.fromhex(e["packed"])), pt)
    for e in v["keys"]:
        seed = pr.mnemonic_to_seed(e["mnemonic"], e["password"])
        check(f"keys[{e['index']}].seed", seed.hex(), e["seed"])
        k = pr.derive_keys(seed, e["index"])
        check(f"keys[{e['index']}].spendingPrivateKey", k["spendingPrivateKey"], e["spendingPrivateKey"])
        check(f"keys[{e['index']}].spendingPublicKey", [str(c) for c in k["spendingPublicKey"]], e["spendingPublicKey"])
        check(f"keys[{e['index']}].packed", jubjub.pack(k["spendingPublicKey"]).hex(), e["spendingPublicKeyPacked"])
        check(f"keys[{e['index']}].viewingPrivateKey", k["viewingPrivateKey"], e["viewingPrivateKey"])
        check(f"keys[{e['index']}].nullifyingKey", k["nullifyingKey"], int(e["nullifyingKey"]))
        check(f"keys[{e['index']}].masterPublicKey", k["masterPublicKey"], int(e["masterPublicKey"]))
    for i, e in enumerate(v["eddsa"]):
        msg, r8, s, a = int(e["message"]), tuple(map(int, e["R8"])), int(e["S"]), tuple(map(int, e["publicKey"]))
        if e["valid"]:
            prv = bytes.fromhex(e["privateKey"])
            check(f"eddsa[{i}].pub", eddsa.prv2pub(prv), a)
            check(f"eddsa[{i}].sig", eddsa.sign(prv, msg, H), (r8, s))
        check(f"eddsa[{i}].verify ({e.get('reason', 'valid')})", eddsa.verify(msg, r8, s, a, H), e["valid"])
    m = v["merkle"]
    leaves = [int(x) for x in m["leaves"]]
    check("merkle.zeroValue", pr.ZERO_VALUE, int(m["zeroValue"]))
    check("merkle.emptyRoot", pr.merkle_root([]), int(m["emptyRoot"]))
    check("merkle.root", pr.merkle_root(leaves), int(m["root"]))
    check("merkle.path3", pr.merkle_path(leaves, 3), [int(x) for x in m["pathForIndex3"]])
    n = v["notes"]
    check("notes.tokenHash", int(n["tokenAddress"], 16), int(n["tokenHash"]))
    npk = pr.note_public_key(int(n["masterPublicKey"]), int(n["random"]))
    check("notes.npk", npk, int(n["notePublicKey"]))
    check("notes.commitment", pr.commitment(npk, int(n["tokenHash"]), int(n["value"])), int(n["commitment"]))
    check("notes.nullifier", pr.nullifier(int(n["nullifyingKey"]), n["leafIndex"]), int(n["nullifier"]))
    for e in v["boundParamsHash"]:
        check(f"boundParamsHash[{len(e['bytesHex'])}]", pr.bound_params_hash(bytes.fromhex(e["bytesHex"])), int(e["output"]))
    for sc in v["transact"]:
        verify_transact(sc)


def verify_transact(sc):
    """Check every relation Transact(N, M) constrains, plus the scenario's signature, from the witness alone."""
    H, w, tag = pr.H, {k: (list(map(int, x)) if isinstance(x, list) else int(x)) for k, x in sc["witness"].items()}, sc["shape"]
    n, m = len(w["nullifiers"]), len(w["commitmentsOut"])
    check(f"{tag} public signals", [str(x) for x in [w["merkleRoot"], w["boundParamsHash"], *w["nullifiers"], *w["commitmentsOut"]]], sc["publicSignals"])
    check(f"{tag} leaves root", pr.merkle_root([int(x) for x in sc["leaves"]]), w["merkleRoot"])
    mpk = H([w["publicKey"][0], w["publicKey"][1], w["nullifyingKey"]])
    for i in range(n):
        npk = H([mpk, w["randomIn"][i]])
        leaf = H([npk, w["token"], w["valueIn"][i]])
        path = w["pathElements"][16 * i:16 * (i + 1)]
        check(f"{tag} input {i} merkle", pr.root_from_path(leaf, path, w["leavesIndices"][i]), w["merkleRoot"])
        check(f"{tag} input {i} nullifier", H([w["nullifyingKey"], w["leavesIndices"][i]]), w["nullifiers"][i])
        check(f"{tag} input {i} value range", 0 <= w["valueIn"][i] < 1 << 120, True)
    check(f"{tag} distinct leaves", len(set(w["leavesIndices"])), n)
    for j in range(m):
        check(f"{tag} output {j} commitment", H([w["npkOut"][j], w["token"], w["valueOut"][j]]), w["commitmentsOut"][j])
        check(f"{tag} output {j} value range", 0 <= w["valueOut"][j] < 1 << 120, True)
    check(f"{tag} balance", sum(w["valueIn"]), sum(w["valueOut"]))
    msg = H([w["merkleRoot"], w["boundParamsHash"], *w["nullifiers"], *w["commitmentsOut"]])
    check(f"{tag} spend message", msg, int(sc["spendMessage"]))
    r8, s = (w["signature"][0], w["signature"][1]), w["signature"][2]
    check(f"{tag} signature verifies", eddsa.verify(msg, r8, s, tuple(w["publicKey"]), H), True)
    alice = pr.derive_keys(pr.mnemonic_to_seed("legal winner thank year wave sausage worth useful legal winner thank yellow"), 0)
    check(f"{tag} signer is alice", tuple(w["publicKey"]), alice["spendingPublicKey"])
    check(f"{tag} deterministic signature", eddsa.sign(bytes.fromhex(alice["spendingPrivateKey"]), msg, H), (r8, s))


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    verify_curve()
    verify_reference_fixtures(root)
    verify_poseidon_params(root)
    verify_vectors(json.load(open(os.path.join(root, "bls/vectors/bls-vectors.json"))))
    print(f"OK: {len(CHECKS)} checks passed")


if __name__ == "__main__":
    main()
