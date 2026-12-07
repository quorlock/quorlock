// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {KeccakF} from "./KeccakF.sol";

/// @notice SHAKE128 / SHAKE256 sponge over memory (FIPS 202).
/// @dev A state is a memory pointer `st` to KeccakF.STATE_BYTES of working space followed by a
///      squeeze buffer of OUT_BYTES. `absorb` resets the state, so one state can be reused for
///      many hashes. After `absorb` the first output block is already in the buffer; call
///      `squeezeNext` for every further block.
library Shake {
    uint256 internal constant RATE128 = 168;
    uint256 internal constant RATE256 = 136;

    /// @dev Offset of the output buffer inside a state. It has 32 bytes of slack after RATE128.
    uint256 internal constant OUT = 2528;
    uint256 internal constant TOTAL_BYTES = 2528 + 168 + 64;

    function newState() internal pure returns (uint256 st) {
        assembly ("memory-safe") {
            st := mload(0x40)
            mstore(0x40, add(st, TOTAL_BYTES))
        }
        KeccakF.initRoundConstants(st);
    }

    /// @dev Pointer to the current output block (`rate` valid bytes).
    function out(uint256 st) internal pure returns (uint256 p) {
        p = st + OUT;
    }

    /// @dev Resets the state, absorbs `len` bytes at `src` with SHAKE padding, permutes and writes
    ///      the first output block to the buffer.
    function absorb(uint256 st, uint256 src, uint256 len, uint256 rate) internal pure {
        assembly ("memory-safe") {
            for { let i := 0 } lt(i, 800) { i := add(i, 32) } { mstore(add(st, i), 0) }
        }
        while (len >= rate) {
            _xorBlock(st, src, rate);
            KeccakF.permute(st);
            src += rate;
            len -= rate;
        }
        // Final partial block: copy into the (zeroed) output buffer and pad there.
        uint256 buf = st + OUT;
        assembly ("memory-safe") {
            for { let i := 0 } lt(i, 200) { i := add(i, 32) } { mstore(add(buf, i), 0) }
            for { let i := 0 } lt(i, len) { i := add(i, 32) } { mstore(add(buf, i), mload(add(src, i))) }
            // clear anything copied past len
            for { let i := len } lt(i, and(add(len, 31), not(31))) { i := add(i, 1) } { mstore8(add(buf, i), 0) }
            mstore8(add(buf, len), 0x1f)
            let last := add(buf, sub(rate, 1))
            mstore8(last, or(byte(0, mload(last)), 0x80))
        }
        _xorBlock(st, buf, rate);
        KeccakF.permute(st);
        _extract(st, rate);
    }

    /// @dev Permutes and writes the next output block to the buffer.
    function squeezeNext(uint256 st, uint256 rate) internal pure {
        KeccakF.permute(st);
        _extract(st, rate);
    }

    /// @dev One-shot helper: SHAKE over `data`, returning `outLen` bytes.
    function shake(bytes memory data, uint256 rate, uint256 outLen) internal pure returns (bytes memory res) {
        uint256 st = newState();
        uint256 src;
        assembly ("memory-safe") {
            src := add(data, 32)
        }
        absorb(st, src, data.length, rate);
        res = new bytes(outLen);
        uint256 dst;
        assembly ("memory-safe") {
            dst := add(res, 32)
        }
        uint256 o = st + OUT;
        while (true) {
            uint256 n = outLen < rate ? outLen : rate;
            _copy(dst, o, n);
            outLen -= n;
            if (outLen == 0) break;
            dst += n;
            squeezeNext(st, rate);
        }
    }

    function _copy(uint256 dst, uint256 src, uint256 n) private pure {
        assembly ("memory-safe") {
            let full := and(n, not(31))
            for { let i := 0 } lt(i, full) { i := add(i, 32) } { mstore(add(dst, i), mload(add(src, i))) }
            for { let i := full } lt(i, n) { i := add(i, 1) } { mstore8(add(dst, i), byte(0, mload(add(src, i)))) }
        }
    }

    /// @dev lanes ^= little-endian 64-bit words of src[0..rate).
    function _xorBlock(uint256 st, uint256 src, uint256 rate) private pure {
        assembly ("memory-safe") {
            let lanes := shr(3, rate)
            for { let i := 0 } lt(i, lanes) { i := add(i, 1) } {
                let x := shr(192, mload(add(src, shl(3, i))))
                // byte-swap 64
                x := or(shl(8, and(x, 0x00ff00ff00ff00ff)), and(shr(8, x), 0x00ff00ff00ff00ff))
                x := or(shl(16, and(x, 0x0000ffff0000ffff)), and(shr(16, x), 0x0000ffff0000ffff))
                x := and(or(shl(32, x), shr(32, x)), 0xffffffffffffffff)
                let p := add(st, shl(5, i))
                mstore(p, xor(mload(p), x))
            }
        }
    }

    /// @dev buffer[0..rate) = little-endian bytes of the first rate/8 lanes.
    function _extract(uint256 st, uint256 rate) private pure {
        assembly ("memory-safe") {
            let buf := add(st, OUT)
            let lanes := shr(3, rate)
            for { let i := 0 } lt(i, lanes) { i := add(i, 1) } {
                let x := mload(add(st, shl(5, i)))
                x := or(shl(8, and(x, 0x00ff00ff00ff00ff)), and(shr(8, x), 0x00ff00ff00ff00ff))
                x := or(shl(16, and(x, 0x0000ffff0000ffff)), and(shr(16, x), 0x0000ffff0000ffff))
                x := and(or(shl(32, x), shr(32, x)), 0xffffffffffffffff)
                mstore(add(buf, shl(3, i)), shl(192, x))
            }
        }
    }
}
