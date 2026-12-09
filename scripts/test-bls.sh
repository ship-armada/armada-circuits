#!/usr/bin/env bash
# ABOUTME: Runs the BLS12-381 tests that need no full circuit build: JS reference, template circuits, Python check.
# ABOUTME: The compiled-Transact and prove tests run from scripts/test.sh after compile + setup:dev.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test \
  tests/bls/poseidon-params.test.js \
  tests/bls/poseidon.test.js \
  tests/bls/jubjub-eddsa.test.js \
  tests/bls/primitives.test.js \
  tests/bls/vectors.test.js \
  tests/bls/circuits.test.js
(cd bls/py && python3 -m unittest discover -s tests)
