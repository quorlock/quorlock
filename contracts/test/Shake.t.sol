// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Shake} from "../src/lib/Shake.sol";
import {PQ} from "./utils/PQ.sol";

contract ShakeTest is Test {
    function _check(uint256 bits, bytes memory data, uint256 outLen) internal {
        uint256 rate = bits == 128 ? Shake.RATE128 : Shake.RATE256;
        assertEq(Shake.shake(data, rate, outLen), PQ.shake(bits, data, outLen));
    }

    function test_shake256_empty() public {
        _check(256, "", 32);
    }

    function test_shake_vectors_match_noble() public {
        bytes memory big = new bytes(1952);
        for (uint256 i; i < big.length; i++) big[i] = bytes1(uint8(i * 7 + 3));
        _check(256, big, 64); // tr = H(pk)
        _check(256, hex"616263", 300); // multi-block squeeze
        _check(128, big, 840); // ExpandA-sized squeeze
        bytes memory edge = new bytes(135); // rate-1 bytes: padding bytes 0x1f|0x80 share a byte
        _check(256, edge, 48);
        bytes memory exact = new bytes(168); // exactly one block
        _check(128, exact, 200);
    }
}
