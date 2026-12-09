// ABOUTME: Desktop-browser proving benchmark (#674 M7): headless Chrome runs snarkjs's browser build on the same
// ABOUTME: artifacts and witnesses as the native benchmark (bench-prove.js). See ../README.md for the directory layout.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

// Static server root: the directory holding armada-circuits/ and the BN254 / --O2 artifact trees (see ../README.md).
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.BENCH_ROOT || path.join(HERE, '../../../..'));
const RUNS = Number(process.env.BENCH_RUNS || 3);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (req.url === '/' || req.url === '/index.html') return fs.createReadStream(path.join(HERE, 'index.html')).pipe(res.writeHead(200, { 'content-type': 'text/html' }));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(8765);

const configs = {
  'bn254-as-shipped (O1)': { dir: 'bn254-dev/build', w: 'armada-circuits/bls/bench/witnesses-bn254.json' },
  'bls12381-as-shipped (O1)': { dir: 'armada-circuits/build', w: 'armada-circuits/bls/bench/witnesses-bls.json' },
  'bn254-O2': { dir: 'bench-o2/bn254', w: 'armada-circuits/bls/bench/witnesses-bn254.json' },
  'bls12381-O2': { dir: 'bench-o2/bls', w: 'armada-circuits/bls/bench/witnesses-bls.json' },
};
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 600000 });
const rows = [];
let env;
for (const [name, cfg] of Object.entries(configs)) {
  const witnesses = JSON.parse(fs.readFileSync(path.join(ROOT, cfg.w), 'utf8'));
  for (const shape of ['1x2', '8x4']) {
    const page = await browser.newPage(); // fresh page per measurement
    await page.goto('http://localhost:8765/');
    const w = witnesses.find((x) => x.shape === shape).witness;
    const r = await page.evaluate((a, b, c, d) => window.bench(a, b, c, d),
      `/${cfg.dir}/${shape}/main_${shape}_js/main_${shape}.wasm`, `/${cfg.dir}/${shape}/final.zkey`, w, RUNS);
    const sorted = [...r.times].sort((x, y) => x - y);
    rows.push({ config: name, shape, medianMs: Math.round(sorted[Math.floor(sorted.length / 2)]), minMs: Math.round(sorted[0]), maxMs: Math.round(sorted.at(-1)), warmupMs: Math.round(r.warmup) });
    env = { ua: r.ua, threads: r.threads, runs: RUNS };
    console.error(`${name} ${shape}: median ${rows.at(-1).medianMs} ms`);
    await page.close();
  }
}
await browser.close();
server.close();
console.log(JSON.stringify({ env, rows }, null, 1));
