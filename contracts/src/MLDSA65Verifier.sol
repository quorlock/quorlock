// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MLDSA65} from "./lib/MLDSA65.sol";
import {SSTORE2} from "./lib/SSTORE2.sol";
import {IMLDSA65Verifier} from "./interfaces/IMLDSA65Verifier.sol";

/// @title Shared on-chain ML-DSA-65 verifier and expanded-key registry
/// @notice keyId = keccak256(publicKey). Registration computes tr, NTT(t1·2^d) and Â on-chain from the
///         public key (never trusting caller-supplied expansions) and stores them as contract code.
contract MLDSA65Verifier is IMLDSA65Verifier {
    uint256 private constant HALF = 13856; // MLDSA65.EXPANDED_BYTES / 2, // 13856 = 433 words, two code chunks

    struct Expanded {
        address lo;
        address hi;
    }

    mapping(bytes32 => Expanded) private _expanded;

    constructor() {
        assert(HALF * 2 == MLDSA65.EXPANDED_BYTES);
    }

    event KeyRegistered(bytes32 indexed keyId, address lo, address hi);

    function verify(bytes calldata publicKey, bytes calldata message, bytes calldata signature)
        external
        pure
        returns (bool)
    {
        return MLDSA65.verify(publicKey, message, signature);
    }

    function register(bytes calldata publicKey) external returns (bytes32 keyId) {
        keyId = keccak256(publicKey);
        if (_expanded[keyId].lo != address(0)) return keyId;
        bytes memory blob = MLDSA65.expandKey(publicKey);
        bytes memory lo = new bytes(HALF);
        bytes memory hi = new bytes(HALF);
        assembly ("memory-safe") {
            let src := add(blob, 32)
            for { let i := 0 } lt(i, HALF) { i := add(i, 32) } {
                mstore(add(add(lo, 32), i), mload(add(src, i)))
                mstore(add(add(hi, 32), i), mload(add(add(src, HALF), i)))
            }
        }
        Expanded memory e = Expanded(SSTORE2.write(lo), SSTORE2.write(hi));
        _expanded[keyId] = e;
        emit KeyRegistered(keyId, e.lo, e.hi);
    }

    function isRegistered(bytes32 keyId) external view returns (bool) {
        return _expanded[keyId].lo != address(0);
    }

    function verifyRegistered(bytes32 keyId, bytes calldata message, bytes calldata signature)
        external
        view
        returns (bool)
    {
        Expanded memory e = _expanded[keyId];
        if (e.lo == address(0)) return false;
        bytes memory blob = new bytes(MLDSA65.EXPANDED_BYTES);
        uint256 dst;
        assembly ("memory-safe") {
            dst := add(blob, 32)
        }
        SSTORE2.readInto(e.lo, dst, 0, HALF);
        SSTORE2.readInto(e.hi, dst + HALF, 0, HALF);
        return MLDSA65.verifyExpanded(blob, message, signature);
    }
}
