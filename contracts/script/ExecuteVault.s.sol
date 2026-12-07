// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {PQVault} from "../src/PQVault.sol";

/// @notice Two steps:
///   1. Without SIG_FILE: prints the digest the owner must sign (and the deadline to reuse).
///   2. With SIG_FILE: submits the signed action. The submitter (PRIVATE_KEY) only pays gas.
///
/// Env:
///   VAULT, TARGET            addresses
///   VALUE                    wei (default 0)
///   DATA                     calldata hex (default 0x)
///   GAS_LIMIT                gas for the inner call (default 100000)
///   DEADLINE                 unix time; required in step 2, default now + 30 min in step 1
///   SIG_FILE                 file holding the 3309-byte ML-DSA-65 signature as 0x-hex
///   PRIVATE_KEY              gas account / relayer key (step 2)
///
/// forge script script/ExecuteVault.s.sol --rpc-url $RPC_URL [--broadcast]
contract ExecuteVault is Script {
    function run() external {
        PQVault vault = PQVault(payable(vm.envAddress("VAULT")));
        address target = vm.envAddress("TARGET");
        uint256 value = vm.envOr("VALUE", uint256(0));
        bytes memory data = vm.envOr("DATA", bytes(""));
        uint256 gasLimit = vm.envOr("GAS_LIMIT", uint256(100_000));
        string memory sigFile = vm.envOr("SIG_FILE", string(""));

        if (bytes(sigFile).length == 0) {
            uint256 deadline = vm.envOr("DEADLINE", block.timestamp + 30 minutes);
            uint256 n = vault.nonce();
            bytes32 digest = vault.hashExecute(n, target, value, data, gasLimit, deadline);
            console.log("nonce    ", n);
            console.log("deadline ", deadline);
            console.log("digest   ", vm.toString(digest));
            console.log("Sign the digest (32 bytes, ML-DSA-65, empty context), save the signature hex to a file,");
            console.log("then rerun with SIG_FILE=<file> DEADLINE=<deadline above> --broadcast.");
            return;
        }

        uint256 deadline_ = vm.envUint("DEADLINE");
        bytes memory sig = vm.parseBytes(vm.trim(vm.readFile(sigFile)));
        require(sig.length == 3309, "SIG_FILE must hold a 3309-byte signature");
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));
        vault.execute(target, value, data, gasLimit, deadline_, sig);
        vm.stopBroadcast();
        console.log("executed; next nonce", vault.nonce());
    }
}
