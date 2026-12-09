// SPDX-License-Identifier: MIT
// ABOUTME: Benchmark harness (#674 M7): PrivacyPool.verify gas per shape (cold VK slots). Not part of the POC test suite: copy into a POC
// ABOUTME: worktree's test-foundry/, run `forge test --offline --match-contract <name> -vv`, then remove it.
pragma solidity ^0.8.17;

import "forge-std/Test.sol";
import "../contracts/privacy-pool/PrivacyPool.sol";
import "../contracts/privacy-pool/modules/ShieldModule.sol";
import "../contracts/privacy-pool/modules/TransactModule.sol";
import "../contracts/privacy-pool/modules/MerkleModule.sol";
import "../contracts/privacy-pool/modules/VerifierModule.sol";
import "../contracts/cctp/MockUSDCV2.sol";
import "../contracts/cctp/MockCCTPV2.sol";
import "./helpers/PoseidonLinker.sol";

contract VerifyGasBench is Test, PoseidonLinker {
    PrivacyPool internal pool;
    string internal json;

    function setUp() public {
        _linkRealPoseidon();
        json = vm.readFile("test-foundry/fixtures/snark/_verify-gas.json");
        MockUSDCV2 usdc = new MockUSDCV2("Mock USDC", "USDC");
        MockMessageTransmitterV2 transmitter = new MockMessageTransmitterV2(0, address(this));
        MockTokenMessengerV2 messenger = new MockTokenMessengerV2(address(transmitter), address(usdc), 0);
        pool = new PrivacyPool();
        pool.initialize(address(new ShieldModule()), address(new TransactModule()), address(new MerkleModule()), address(new VerifierModule()), address(messenger), address(transmitter), address(usdc), 0, address(this), payable(address(0xFEE)));
        _reg(1, 2, ".s1x2.vk");
        _reg(2, 2, ".s2x2.vk");
        _reg(2, 3, ".s2x3.vk");
        _reg(8, 4, ".s8x4.vk");
    }

    function _reg(uint256 n, uint256 m, string memory key) internal {
        pool.setVerificationKey(n, m, abi.decode(vm.parseJsonBytes(json, key), (VerifyingKey)));
    }

    function _measure(string memory key) internal {
        Transaction memory t = abi.decode(vm.parseJsonBytes(json, string.concat(".", key, ".tx")), (Transaction));
        uint256 g = gasleft();
        pool.verify(t);
        emit log_named_uint(key, g - gasleft());
    }

    function test_1x2() public { _measure("s1x2"); }
    function test_2x2() public { _measure("s2x2"); }
    function test_2x3() public { _measure("s2x3"); }
    function test_8x4() public { _measure("s8x4"); }
}
