// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Stores bytes as contract code (cheap to read back with EXTCODECOPY).
/// @dev Runtime code is 0x00 (STOP) || data, so the pointer cannot be called meaningfully.
library SSTORE2 {
    error WriteFailed();

    uint256 internal constant MAX_BYTES = 24575;

    function write(bytes memory data) internal returns (address pointer) {
        require(data.length <= MAX_BYTES, "SSTORE2: too large");
        // PUSH2 size, DUP1, PUSH1 0x0c, PUSH1 0, CODECOPY, PUSH1 0, RETURN, then STOP || data
        bytes memory init = abi.encodePacked(hex"61", uint16(data.length + 1), hex"80600c6000396000f3", hex"00", data);
        assembly ("memory-safe") {
            pointer := create(0, add(init, 32), mload(init))
        }
        if (pointer == address(0)) revert WriteFailed();
    }

    function read(address pointer) internal view returns (bytes memory data) {
        uint256 size = pointer.code.length;
        require(size > 0, "SSTORE2: empty");
        data = new bytes(size - 1);
        assembly ("memory-safe") {
            extcodecopy(pointer, add(data, 32), 1, sub(size, 1))
        }
    }

    /// @dev Copies `len` data bytes starting at data offset `start` to memory `dst`.
    function readInto(address pointer, uint256 dst, uint256 start, uint256 len) internal view {
        assembly ("memory-safe") {
            extcodecopy(pointer, dst, add(start, 1), len)
        }
    }
}
