// ABOUTME: Desktop-native proving benchmark (#674 M7): for each configuration and shape, runs bench-prove-one.js in a
// ABOUTME: fresh process (5 timed runs after 1 warm-up), reporting median / min / max, peak RSS and artifact sizes.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const RUNS = Number(process.env.BENCH_RUNS || 5);
const SHAPES = ["1x2", "2x2", "2x3", "8x4"];
// name → { dir: build root with <shape>/ subdirs, zkey filename, witnesses file, wasm layout }
const configs = JSON.parse(process.argv[2]);

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const mb = (f) => (fs.statSync(f).size / 1e6).toFixed(1);
const rows = [];
for (const [name, cfg] of Object.entries(configs)) {
  const witnesses = JSON.parse(fs.readFileSync(cfg.witnesses, "utf8"));
  for (const shape of SHAPES) {
    const w = witnesses.find((x) => x.shape === shape);
    const dir = path.join(cfg.dir, shape);
    const wasm = path.join(dir, `main_${shape}_js`, `main_${shape}.wasm`);
    const zkey = path.join(dir, cfg.zkey || "final.zkey");
    const vkey = path.join(dir, cfg.vkey || "vkey.json");
    const arg = JSON.stringify({ wasm, zkey, vkey, input: w.witness, runs: RUNS + 1 });
    const res = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, "bench-prove-one.js"), arg], { maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
    const timed = res.times.slice(1); // drop the warm-up run (module and curve initialisation)
    rows.push({ config: name, shape, medianMs: Math.round(median(timed)), minMs: Math.round(Math.min(...timed)), maxMs: Math.round(Math.max(...timed)), firstMs: Math.round(res.times[0]), peakRssMb: res.peakRssMb, zkeyMb: mb(zkey), wasmMb: mb(wasm) });
    console.error(`${name} ${shape}: median ${rows.at(-1).medianMs} ms`);
  }
}
const env = { node: process.version, cpu: os.cpus()[0].model, cores: os.cpus().length, ramGb: Math.round(os.totalmem() / 2 ** 30), snarkjs: JSON.parse(fs.readFileSync(path.join(__dirname, "../../node_modules/snarkjs/package.json"), "utf8")).version, runs: RUNS, date: new Date().toISOString() };
process.stdout.write(JSON.stringify({ env, rows }, null, 1) + "\n");
