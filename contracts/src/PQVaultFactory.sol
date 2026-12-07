// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQVault} from "./PQVault.sol";
import {IMLDSA65Verifier} from "./interfaces/IMLDSA65Verifier.sol";

/// @title PQVaultFactory: deterministic EIP-1167 clones of PQVault
/// @notice The CREATE2 salt binds the public key, the verifier and a user salt, so nobody can
///         front-run a predicted address with a different key or a malicious verifier.
contract PQVaultFactory {
    address public immutable implementation;
    IMLDSA65Verifier public immutable defaultVerifier;

    event VaultCreated(address indexed vault, bytes32 indexed keyId, address indexed verifier, bytes32 salt);

    error CreateFailed();

    constructor(IMLDSA65Verifier defaultVerifier_) {
        defaultVerifier = defaultVerifier_;
        implementation = address(new PQVault());
    }

    /// @param verifierOverride address(0) to use the default verifier, or an existing verifier
    function createVault(bytes calldata publicKey, bytes32 salt, address verifierOverride)
        external
        returns (address vault)
    {
        IMLDSA65Verifier v = _verifier(verifierOverride);
        bytes32 keyId = keccak256(publicKey);
        bytes memory code = _cloneCode();
        bytes32 s = _salt(keyId, address(v), salt);
        assembly ("memory-safe") {
            vault := create2(0, add(code, 32), mload(code), s)
        }
        if (vault == address(0)) revert CreateFailed();
        PQVault(payable(vault)).initialize(v, publicKey);
        emit VaultCreated(vault, keyId, address(v), salt);
    }

    function predictVault(bytes calldata publicKey, bytes32 salt, address verifierOverride)
        external
        view
        returns (address)
    {
        bytes32 s = _salt(keccak256(publicKey), address(_verifier(verifierOverride)), salt);
        bytes32 h = keccak256(abi.encodePacked(bytes1(0xff), address(this), s, keccak256(_cloneCode())));
        return address(uint160(uint256(h)));
    }

    function _verifier(address o) internal view returns (IMLDSA65Verifier) {
        return o == address(0) ? defaultVerifier : IMLDSA65Verifier(o);
    }

    function _salt(bytes32 keyId, address verifier, bytes32 salt) internal pure returns (bytes32) {
        return keccak256(abi.encode(keyId, verifier, salt));
    }

    function _cloneCode() internal view returns (bytes memory) {
        return abi.encodePacked(
            hex"3d602d80600a3d3981f3363d3d373d3d3d363d73", implementation, hex"5af43d82803e903d91602b57fd5bf3"
        );
    }
}
