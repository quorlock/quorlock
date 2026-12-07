// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {MLDSA65Verifier} from "../src/MLDSA65Verifier.sol";
import {PQ} from "./utils/PQ.sol";

contract MLDSA65VerifierTest is Test {
    MLDSA65Verifier verifier;
    bytes32 constant SEED = keccak256("verifier seed");
    bytes pk;
    bytes message = abi.encodePacked(keccak256("hello post-quantum"));
    bytes sig;

    function setUp() public {
        verifier = new MLDSA65Verifier();
        pk = PQ.keygen(SEED);
        sig = PQ.sign(SEED, message);
    }

    function _flip(bytes memory b, uint256 i) internal pure returns (bytes memory c) {
        c = bytes.concat(b);
        c[i] = bytes1(uint8(c[i]) ^ 0x01);
    }

    function test_sizes() public view {
        assertEq(pk.length, 1952);
        assertEq(sig.length, 3309);
    }

    function test_verify_valid_rawKey() public view {
        uint256 g = gasleft();
        assertTrue(verifier.verify(pk, message, sig));
        console.log("verify (raw key) gas", g - gasleft());
    }

    function test_verify_rejectsWrongMessage() public view {
        assertFalse(verifier.verify(pk, abi.encodePacked(keccak256("other")), sig));
    }

    function test_verify_rejectsTamperedChallenge() public view {
        assertFalse(verifier.verify(pk, message, _flip(sig, 0)));
    }

    function test_verify_rejectsTamperedZ() public view {
        assertFalse(verifier.verify(pk, message, _flip(sig, 1000)));
    }

    function test_verify_rejectsTamperedHint() public view {
        // flipping a hint count byte makes the encoding malformed or changes w1
        assertFalse(verifier.verify(pk, message, _flip(sig, 3309 - 1)));
    }

    function test_verify_rejectsWrongKey() public {
        bytes memory otherPk = PQ.keygen(keccak256("someone else"));
        assertFalse(verifier.verify(otherPk, message, sig));
    }

    function test_verify_rejectsBadLengths() public view {
        assertFalse(verifier.verify(pk, message, bytes.concat(sig, hex"00")));
        assertFalse(verifier.verify(bytes.concat(pk, hex"00"), message, sig));
    }

    function test_register_and_verify() public {
        uint256 g = gasleft();
        bytes32 id = verifier.register(pk);
        console.log("register gas", g - gasleft());
        assertEq(id, keccak256(pk));
        assertTrue(verifier.isRegistered(id));
        g = gasleft();
        assertTrue(verifier.verifyRegistered(id, message, sig));
        console.log("verify (registered) gas", g - gasleft());
        assertFalse(verifier.verifyRegistered(id, message, _flip(sig, 5)));
        assertFalse(verifier.verifyRegistered(id, abi.encodePacked(bytes32(0)), sig));
    }

    function test_register_isIdempotent() public {
        bytes32 a = verifier.register(pk);
        uint256 g = gasleft();
        bytes32 b = verifier.register(pk);
        assertLt(g - gasleft(), 150_000);
        assertEq(a, b);
    }

    function test_verifyRegistered_unknownKeyIsFalse() public view {
        assertFalse(verifier.verifyRegistered(keccak256(pk), message, sig));
    }

    function test_manySignatures_matchNoble() public {
        for (uint256 i; i < 3; i++) {
            bytes memory m = abi.encodePacked(keccak256(abi.encode(i)));
            assertTrue(verifier.verify(pk, m, PQ.sign(SEED, m)));
        }
    }

    function testFuzz_randomMessage_validAndTamperRejected(bytes32 m, uint16 pos) public {
        verifier.register(pk);
        bytes32 id = keccak256(pk);
        bytes memory message_ = abi.encodePacked(m);
        bytes memory s = PQ.sign(SEED, message_);
        assertTrue(verifier.verifyRegistered(id, message_, s));
        // flipping any single bit of the signature must make it invalid
        bytes memory t = bytes.concat(s);
        uint256 i = uint256(pos) % t.length;
        t[i] = bytes1(uint8(t[i]) ^ uint8(1 << (uint256(pos) % 8)));
        assertFalse(verifier.verifyRegistered(id, message_, t));
    }
}
