// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {Shake} from "../src/lib/Shake.sol";
import {KeccakF} from "../src/lib/KeccakF.sol";
import {MLDSA65} from "../src/lib/MLDSA65.sol";

/// @dev Gas profile of the building blocks (run with -vv).
contract ProfileTest is Test {
    function test_profile() public view {
        uint256 st = Shake.newState();
        uint256 g = gasleft();
        KeccakF.permute(st);
        console.log("keccak-f permute", g - gasleft());

        bytes memory z = MLDSA65.ZETAS;
        uint256 zt;
        uint256 p;
        uint256 q;
        assembly {
            zt := add(z, 32)
            p := mload(0x40)
            q := add(p, 8192)
            mstore(0x40, add(p, 16384))
        }
        g = gasleft();
        MLDSA65._ntt(p, zt);
        console.log("ntt", g - gasleft());
        g = gasleft();
        MLDSA65._invNtt(p, zt);
        console.log("invNtt", g - gasleft());
        g = gasleft();
        MLDSA65._mulAcc(p, q, q);
        console.log("mulAcc", g - gasleft());
        g = gasleft();
        MLDSA65._mulAccPacked(p, q, q);
        console.log("mulAccPacked", g - gasleft());
        g = gasleft();
        MLDSA65._useHintPack(p, 0, q);
        console.log("useHintPack", g - gasleft());
        g = gasleft();
        MLDSA65._zero(p);
        console.log("zero", g - gasleft());
    }
}
