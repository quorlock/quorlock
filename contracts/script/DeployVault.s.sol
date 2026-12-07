// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {MLDSA65Verifier} from "../src/MLDSA65Verifier.sol";
import {PQVaultFactory} from "../src/PQVaultFactory.sol";
import {IMLDSA65Verifier} from "../src/interfaces/IMLDSA65Verifier.sol";

/// @notice Deploys the verifier (unless VERIFIER is set) and the factory, then optionally a vault.
///
/// Env:
///   PRIVATE_KEY   gas account that pays for the deployment (testnet only!)
///   VERIFIER      optional: reuse an existing MLDSA65Verifier
///   FACTORY       optional: reuse an existing PQVaultFactory (skips verifier + factory deploy)
///   PK_FILE       optional: file holding the owner's ML-DSA-65 public key as 0x-hex -> creates a vault
///   SALT          optional: bytes32 salt for the vault address (default 0)
///   REGISTER_KEY  optional: "true" to also register the expanded key (~25M gas, makes owner actions ~4M)
///
/// forge script script/DeployVault.s.sol --rpc-url $RPC_URL --broadcast --slow
contract DeployVault is Script {
    function run() external {
        uint256 pkey = vm.envUint("PRIVATE_KEY");
        address factoryAddr = vm.envOr("FACTORY", address(0));
        address verifierAddr = vm.envOr("VERIFIER", address(0));

        vm.startBroadcast(pkey);
        PQVaultFactory factory;
        if (factoryAddr == address(0)) {
            if (verifierAddr == address(0)) verifierAddr = address(new MLDSA65Verifier());
            factory = new PQVaultFactory(IMLDSA65Verifier(verifierAddr));
        } else {
            factory = PQVaultFactory(factoryAddr);
            verifierAddr = address(factory.defaultVerifier());
        }
        console.log("verifier      ", verifierAddr);
        console.log("factory       ", address(factory));
        console.log("implementation", factory.implementation());

        string memory pkFile = vm.envOr("PK_FILE", string(""));
        if (bytes(pkFile).length != 0) {
            bytes memory ownerPk = vm.parseBytes(vm.trim(vm.readFile(pkFile)));
            require(ownerPk.length == 1952, "PK_FILE must hold a 1952-byte ML-DSA-65 public key");
            bytes32 salt = vm.envOr("SALT", bytes32(0));
            address vault = factory.createVault(ownerPk, salt, address(0));
            console.log("vault         ", vault);
            if (vm.envOr("REGISTER_KEY", false)) {
                IMLDSA65Verifier(verifierAddr).register(ownerPk);
                console.log("owner key registered", vm.toString(keccak256(ownerPk)));
            }
        }
        vm.stopBroadcast();
    }
}
