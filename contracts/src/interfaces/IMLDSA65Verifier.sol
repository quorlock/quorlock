// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IMLDSA65Verifier {
    /// @notice Full verification from a raw 1952-byte public key (expands Â every call).
    function verify(bytes calldata publicKey, bytes calldata message, bytes calldata signature)
        external
        pure
        returns (bool);

    /// @notice Precomputes and stores the expanded form of `publicKey`. Anyone may call it.
    function register(bytes calldata publicKey) external returns (bytes32 keyId);

    function isRegistered(bytes32 keyId) external view returns (bool);

    /// @notice Verification with a registered key. Returns false if the key is not registered.
    function verifyRegistered(bytes32 keyId, bytes calldata message, bytes calldata signature)
        external
        view
        returns (bool);
}
