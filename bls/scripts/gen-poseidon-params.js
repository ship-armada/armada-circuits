// ABOUTME: Writes bls/params/poseidon-bls12-381.json (Poseidon constants for t = 2..17 over BLS12-381 Fr).
// ABOUTME: Deterministic: rerunning must reproduce the committed file byte-for-byte (checked by tests).
"use strict";
const fs = require("fs");
const path = require("path");
const { buildParamSet } = require("../js/poseidon-params");
const { BLS12_381_FR } = require("../js/fields");

const out = path.join(__dirname, "../params/poseidon-bls12-381.json");
fs.writeFileSync(out, JSON.stringify(buildParamSet(BLS12_381_FR, "bls12-381-fr"), null, 1) + "\n");
console.log(`wrote ${out}`);
