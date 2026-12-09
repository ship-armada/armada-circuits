#!/usr/bin/env bash
set -euo pipefail

# Run circuit tests and static analysis.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$SCRIPT_DIR")"

cd "$ROOT"

echo "Running static analysis..."
npm run lint:circom

echo "Running tests..."
# BLS12-381 branch: the BN254 tests (tests/diff-test.js, tests/nullifier-uniqueness-test.js,
# tests/eddsa-malleability-test.js) replay BN254 fixtures and circomlibjs keys, so they cannot run
# against these circuits. Their checks are covered by tests/bls/transact-circuit.test.js and
# tests/bls/prove.test.js, which use the BLS12-381 vectors (docs/BLS_PRIMITIVES.md).
# Needs `npm run compile && npm run setup:dev` (prove.test.js needs the zkeys).
echo ""
echo "── node --test tests/bls/*.test.js"
node --test tests/bls/*.test.js
echo ""
echo "── python bls/py"
(cd bls/py && python3 -m unittest discover -s tests)
echo ""
echo "All BLS12-381 tests passed."
