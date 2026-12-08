// ABOUTME: Extracts the round constants and MDS matrix from a hadeshash poseidonperm_*.sage file into JSON.
// ABOUTME: Reads the .sage file as text only (never executes it); output is a committed test fixture.
"use strict";
const fs = require("fs");

const [, , sagePath, outPath, sourceUrl] = process.argv;
if (!sagePath || !outPath || !sourceUrl) {
  console.error("usage: node extract-hadeshash-fixture.js <poseidonperm.sage> <out.json> <source-url>");
  process.exit(1);
}
const text = fs.readFileSync(sagePath, "utf8");
const grab = (re, what) => {
  const m = text.match(re);
  if (!m) throw new Error(`could not find ${what}`);
  return m[1];
};
const hexList = (s) => s.match(/0x[0-9a-fA-F]+/g);
const t = Number(grab(/^t = (\d+)$/m, "t"));
const fixture = {
  source: sourceUrl,
  t,
  R_F: Number(grab(/^R_F = (\d+)$/m, "R_F")),
  R_P: Number(grab(/^R_P = (\d+)$/m, "R_P")),
  prime: grab(/^prime = (0x[0-9a-fA-F]+)$/m, "prime"),
  roundConstants: hexList(grab(/^round_constants = \[(.*)\]$/m, "round_constants")),
  mds: [],
};
const mdsFlat = hexList(grab(/^MDS_matrix = \[(.*)\]$/m, "MDS_matrix"));
for (let i = 0; i < t; i++) fixture.mds.push(mdsFlat.slice(i * t, (i + 1) * t));
if (fixture.roundConstants.length !== (fixture.R_F + fixture.R_P) * t) throw new Error("constant count mismatch");
if (mdsFlat.length !== t * t) throw new Error("MDS size mismatch");
fs.writeFileSync(outPath, JSON.stringify(fixture, null, 1) + "\n");
console.log(`wrote ${outPath} (t=${t}, ${fixture.roundConstants.length} constants)`);
