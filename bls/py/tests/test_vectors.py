# ABOUTME: unittest wrapper: the Python implementation must reproduce every committed vector and parameter.
# ABOUTME: Run from bls/py: python3 -m unittest discover -s tests (repo root is two levels up).
import os
import unittest

from armada_bls import verify_vectors as vv

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


class TestVectors(unittest.TestCase):
    def test_curve(self):
        vv.verify_curve()

    def test_reference_fixtures(self):
        vv.verify_reference_fixtures(REPO)

    def test_poseidon_params(self):
        vv.verify_poseidon_params(REPO)

    def test_vectors(self):
        import json
        vv.verify_vectors(json.load(open(os.path.join(REPO, "bls/vectors/bls-vectors.json"))))

    def test_tampered_vectors_are_caught(self):
        import copy
        import json
        v = json.load(open(os.path.join(REPO, "bls/vectors/bls-vectors.json")))
        for mutate in (
            lambda x: x["poseidon"][3].__setitem__("output", str(int(x["poseidon"][3]["output"]) + 1)),
            lambda x: x["keys"][0].__setitem__("masterPublicKey", "1"),
            lambda x: x["eddsa"][0].__setitem__("S", str(int(x["eddsa"][0]["S"]) ^ 1)),
            lambda x: x["transact"][0]["witness"]["valueOut"].__setitem__(0, "1"),
        ):
            bad = copy.deepcopy(v)
            mutate(bad)
            with self.assertRaises(AssertionError):
                vv.verify_vectors(bad)

    def test_keccak_known_answer(self):
        from armada_bls.keccak import keccak256
        self.assertEqual(keccak256(b"").hex(), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470")


if __name__ == "__main__":
    unittest.main()
