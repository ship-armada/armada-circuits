#!/usr/bin/env bash
# ABOUTME: Packages build/ artifacts (wasm, zkey, vkey, r1cs per shape) into dist/armada-circuits-<tag>.tgz + SHA256SUMS.
# ABOUTME: Same layout as v0.1.0-dev, so armada-poc scripts/fetch-circuits.sh can install it unchanged.
set -euo pipefail

TAG="${1:?usage: package-release.sh <tag>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="$ROOT/build"
DIST="$ROOT/dist/$TAG"
TARBALL="armada-circuits-${TAG}.tgz"

SHAPES=(1x1 1x2 1x3 2x1 2x2 2x3 3x1 3x2 3x3 4x1 4x2 4x3 5x1 5x2 6x1 6x2 7x1 8x1 8x4)

files=()
for s in "${SHAPES[@]}"; do
  for f in "$s/main_${s}_js/main_${s}.wasm" "$s/final.zkey" "$s/vkey.json" "$s/main_${s}.r1cs"; do
    [ -f "$BUILD/$f" ] || { echo "missing $BUILD/$f (run compile + setup:dev)" >&2; exit 1; }
    files+=("$f")
  done
done

rm -rf "$DIST"
mkdir -p "$DIST"
# Deterministic archive metadata so re-packaging the same files gives the same tarball.
(cd "$BUILD" && COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --numeric-owner -czf "$DIST/$TARBALL" "${files[@]}")

sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
(cd "$BUILD" && sha "${files[@]}") > "$DIST/SHA256SUMS"
(cd "$DIST" && sha "$TARBALL") >> "$DIST/SHA256SUMS"

echo "Wrote $DIST/$TARBALL and $DIST/SHA256SUMS"
echo "tarball sha256:    $(sha "$DIST/$TARBALL" | awk '{print $1}')"
echo "SHA256SUMS sha256: $(sha "$DIST/SHA256SUMS" | awk '{print $1}')"
