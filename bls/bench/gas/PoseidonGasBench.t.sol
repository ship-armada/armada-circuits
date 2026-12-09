// SPDX-License-Identifier: MIT
// ABOUTME: Benchmark harness (#674 M7): on-chain Poseidon T3/T4 gas per hash. Not part of the POC test suite: copy into a POC
// ABOUTME: worktree's test-foundry/, run `forge test --offline --match-contract <name> -vv`, then remove it.
pragma solidity ^0.8.17;

import "forge-std/Test.sol";
import "./helpers/PoseidonLinker.sol";

interface IT3 { function poseidon(bytes32[2] memory) external pure returns (bytes32); }
interface IT4 { function poseidon(bytes32[3] memory) external pure returns (bytes32); }

contract PoseidonGasBench is PoseidonLinker {
    function setUp() public { _linkRealPoseidon(); }

    function test_t3() public {
        IT3 p = IT3(POSEIDON_T3_ADDR);
        uint256 g = gasleft(); p.poseidon([bytes32(uint256(1)), bytes32(uint256(2))]); emit log_named_uint("T3 cold", g - gasleft());
        g = gasleft(); p.poseidon([bytes32(uint256(3)), bytes32(uint256(4))]); emit log_named_uint("T3 warm", g - gasleft());
    }

    function test_t4() public {
        IT4 p = IT4(POSEIDON_T4_ADDR);
        uint256 g = gasleft(); p.poseidon([bytes32(uint256(1)), bytes32(uint256(2)), bytes32(uint256(3))]); emit log_named_uint("T4 cold", g - gasleft());
        g = gasleft(); p.poseidon([bytes32(uint256(4)), bytes32(uint256(5)), bytes32(uint256(6))]); emit log_named_uint("T4 warm", g - gasleft());
    }
}
