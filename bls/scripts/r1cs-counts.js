// ABOUTME: Prints constraint and wire counts for every compiled shape under build/ (reads the .r1cs header).
// ABOUTME: Usage: node bls/scripts/r1cs-counts.js [buildDir]
"use strict";
const fs = require("fs");
const path = require("path");

const SHAPES = ["1x1", "1x2", "1x3", "2x1", "2x2", "2x3", "3x1", "3x2", "3x3", "4x1", "4x2", "4x3", "5x1", "5x2", "6x1", "6x2", "7x1", "8x1", "8x4"];
const buildDir = process.argv[2] || path.join(__dirname, "../../build");

function header(file) {
  const b = fs.readFileSync(file);
  let off = 12;
  const nSections = b.readUInt32LE(8);
  for (let i = 0; i < nSections; i++) {
    const type = b.readUInt32LE(off);
    const size = Number(b.readBigUInt64LE(off + 4));
    if (type === 1) {
      const h = off + 12;
      const fieldSize = b.readUInt32LE(h);
      const q = h + 4 + fieldSize;
      return { wires: b.readUInt32LE(q), constraints: b.readUInt32LE(q + 24), prime: b.subarray(h + 4, h + 4 + fieldSize) };
    }
    off += 12 + size;
  }
  throw new Error(`no header in ${file}`);
}

for (const s of SHAPES) {
  const f = path.join(buildDir, s, `main_${s}.r1cs`);
  if (!fs.existsSync(f)) continue;
  const h = header(f);
  let p = 0n;
  for (let i = h.prime.length - 1; i >= 0; i--) p = (p << 8n) | BigInt(h.prime[i]);
  console.log(`${s}\t${h.constraints}\t${h.wires}\t${p.toString(2).length}-bit prime`);
}
