// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

/// @notice Test helpers that call ../signer/ffi.mjs (Node + @noble/post-quantum).
library PQ {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    string private constant SCRIPT = "../signer/ffi.mjs";

    function _run(string[] memory args) private returns (bytes memory) {
        return vm.ffi(args);
    }

    function keygen(bytes32 seed) internal returns (bytes memory pk) {
        string[] memory a = new string[](4);
        a[0] = "node"; a[1] = SCRIPT; a[2] = "keygen"; a[3] = vm.toString(seed);
        pk = _run(a);
    }

    function sign(bytes32 seed, bytes memory message) internal returns (bytes memory sig) {
        string[] memory a = new string[](5);
        a[0] = "node"; a[1] = SCRIPT; a[2] = "sign"; a[3] = vm.toString(seed); a[4] = vm.toString(message);
        sig = _run(a);
    }

    function shake(uint256 bits, bytes memory data, uint256 outLen) internal returns (bytes memory) {
        string[] memory a = new string[](5);
        a[0] = "node"; a[1] = SCRIPT; a[2] = bits == 128 ? "shake128" : "shake256";
        a[3] = data.length == 0 ? "0x" : vm.toString(data); a[4] = vm.toString(outLen);
        return _run(a);
    }
}
