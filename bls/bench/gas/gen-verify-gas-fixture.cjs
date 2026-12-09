// ABOUTME: Builds the per-shape PrivacyPool.verify gas fixture (#674 M7) for VerifyGasBench.t.sol, on either curve.
// ABOUTME: Run from a POC worktree root (after `forge build`): node <copy of this file> <circuits build dir> <out.json>
// Real VKs for 1x2/2x2/2x3/8x4 are formatted by the worktree's own lib/artifacts.ts; the transactions reuse the
// repo's real 1x2 proof points (valid curve points, so every precompile runs in full; the pairing returns false, which
// costs the same gas). Copy this file into the worktree first so ts-node and ethers resolve from its node_modules.
require('ts-node').register({ transpileOnly: true });
const fs = require('fs');
const path = require('path');
const { Interface, AbiCoder, zeroPadValue, toBeHex, ZeroAddress, ZeroHash } = require('ethers');
const [, , buildDir, out] = process.argv;
const { formatVKeyForSolidity } = require(path.resolve('lib/artifacts.ts'));
const iface = new Interface(JSON.parse(fs.readFileSync('forge-out/PrivacyPool.sol/PrivacyPool.json', 'utf8')).abi);
const txType = iface.getFunction('verify').inputs[0];
const vkType = iface.getFunction('setVerificationKey').inputs[2];
const proofType = txType.components.find((c) => c.name === 'proof');
const coder = AbiCoder.defaultAbiCoder();
const fx = JSON.parse(fs.readFileSync('test-foundry/fixtures/snark/armada-transfer-1x2.json', 'utf8'));
const [, proof] = coder.decode([vkType, proofType, 'uint256[]'], fx.encoded);
const b32 = (n) => zeroPadValue(toBeHex(n), 32);
const res = {};
for (const [n, m] of [[1, 2], [2, 2], [2, 3], [8, 4]]) {
  const vkey = JSON.parse(fs.readFileSync(path.join(buildDir, `${n}x${m}`, 'vkey.json'), 'utf8'));
  const vk = formatVKeyForSolidity(vkey, n, m);
  const tx = {
    proof,
    merkleRoot: b32(7),
    nullifiers: Array.from({ length: n }, (_, i) => b32(100 + i)),
    commitments: Array.from({ length: m }, (_, i) => b32(200 + i)),
    boundParams: { treeNumber: 0, minGasPrice: 0, unshield: 0, chainID: 1, adaptContract: ZeroAddress, adaptParams: ZeroHash, commitmentCiphertext: [] },
    unshieldPreimage: { npk: ZeroHash, token: { tokenType: 0, tokenAddress: ZeroAddress, tokenSubID: 0 }, value: 0 },
  };
  res[`s${n}x${m}`] = { vk: coder.encode([vkType], [vk]), tx: coder.encode([txType], [tx]) };
}
fs.writeFileSync(out, JSON.stringify(res));
console.log(`wrote ${out}`);
