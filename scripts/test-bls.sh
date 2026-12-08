#!/usr/bin/env bash
# ABOUTME: Runs the BLS12-381 reference tests: the JS reference (node --test) and the independent Python check.
# ABOUTME: Both must pass; the Python run recomputes every committed vector and parameter.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test tests/bls/*.test.js
(cd bls/py && python3 -m unittest discover -s tests)
