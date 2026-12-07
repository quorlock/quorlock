// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IMLDSA65Verifier} from "./interfaces/IMLDSA65Verifier.sol";
import {SSTORE2} from "./lib/SSTORE2.sol";

interface IERC20Minimal {
    function transfer(address to, uint256 amount) external returns (bool);
}

/// @title PQVault: a smart account owned by an ML-DSA-65 key
/// @notice The owner never sends transactions. They sign a 32-byte digest off-chain with their
///         post-quantum key; anyone (a relayer or the owner's own gas account) submits it, and the
///         vault checks the signature on-chain before running the call.
///
///         Access levels:
///         - Owner key: any call, through `execute` with an ML-DSA-65 signature.
///         - Key rotation: `rotateOwnerKey` (self-call via `execute`), same vault address.
///         - Agent allowance: one ordinary (ECDSA) address may spend one asset up to a daily limit
///           until an end date, through `agentPay`. Revocable by the owner.
///         - Relayers: may submit signed actions but cannot change target, value, data, gas or
///           deadline, because all of them are in the signed digest.
/// @dev Deployed as EIP-1167 clones by PQVaultFactory. Beta software: not audited.
contract PQVault {
    // ------------------------------------------------------------------ types & constants

    struct Allowance {
        address agent; // ECDSA account allowed to spend
        uint64 expiry; // unix time, exclusive
        address asset; // address(0) = native ETH, otherwise an ERC-20
        uint64 day; // UTC day number of spentToday
        uint128 dailyLimit;
        uint128 spentToday;
    }

    bytes32 public constant EXECUTE_TYPEHASH = keccak256(
        "PQVault.Execute(uint256 chainId,address vault,uint256 nonce,address target,uint256 value,bytes32 dataHash,uint256 gasLimit,uint256 deadline)"
    );

    uint256 public constant PUBLIC_KEY_BYTES = 1952;
    uint256 public constant MIN_ALLOWANCE_DAYS = 1;
    uint256 public constant MAX_ALLOWANCE_DAYS = 365;

    // ------------------------------------------------------------------ storage

    IMLDSA65Verifier public verifier;
    /// @notice SSTORE2 pointer holding the current 1952-byte owner public key.
    address public ownerKeyPointer;
    /// @notice keccak256 of the current owner public key (the verifier's keyId).
    bytes32 public ownerKeyId;
    /// @notice Next nonce an owner signature must use.
    uint256 public nonce;
    Allowance internal _allowance;
    bool private _initialized;
    uint256 private _lock = 1;

    // ------------------------------------------------------------------ events & errors

    event Initialized(address indexed verifier, bytes32 indexed keyId);
    event Executed(uint256 indexed nonce, address indexed target, uint256 value, bytes32 dataHash);
    event OwnerKeyRotated(bytes32 indexed oldKeyId, bytes32 indexed newKeyId);
    event AllowanceSet(address indexed agent, address indexed asset, uint256 dailyLimit, uint256 expiry);
    event AllowanceRevoked(address indexed agent);
    event AgentPayment(address indexed agent, address indexed to, address indexed asset, uint256 amount);
    event Received(address indexed from, uint256 amount);

    error AlreadyInitialized();
    error BadPublicKey();
    error Expired();
    error BadSignature();
    error InsufficientGas();
    error OnlySelf();
    error NotAgent();
    error AllowanceExpired();
    error DailyLimitExceeded(uint256 requested, uint256 remaining);
    error BadAllowance();
    error TransferFailed();
    error Reentrancy();

    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelf();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    /// @dev The implementation contract itself can never be initialized.
    constructor() {
        _initialized = true;
    }

    function initialize(IMLDSA65Verifier verifier_, bytes calldata publicKey) external {
        if (_initialized) revert AlreadyInitialized();
        if (publicKey.length != PUBLIC_KEY_BYTES) revert BadPublicKey();
        _initialized = true;
        _lock = 1;
        verifier = verifier_;
        ownerKeyPointer = SSTORE2.write(publicKey);
        ownerKeyId = keccak256(publicKey);
        emit Initialized(address(verifier_), ownerKeyId);
    }

    receive() external payable {
        emit Received(msg.sender, msg.value);
    }

    // ------------------------------------------------------------------ owner actions

    /// @notice The digest the owner signs (ML-DSA-65, pure mode, empty context, message = these 32 bytes).
    function hashExecute(
        uint256 nonce_,
        address target,
        uint256 value,
        bytes calldata data,
        uint256 gasLimit,
        uint256 deadline
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                EXECUTE_TYPEHASH, block.chainid, address(this), nonce_, target, value, keccak256(data), gasLimit, deadline
            )
        );
    }

    /// @notice Runs `target.call{value, gas: gasLimit}(data)` if `signature` is the owner's ML-DSA-65
    ///         signature over hashExecute(nonce, ...). Anyone may submit; whoever submits pays gas.
    /// @dev If the inner call reverts the whole transaction reverts and the nonce is not used, so the
    ///      same signature can be retried until its deadline.
    function execute(
        address target,
        uint256 value,
        bytes calldata data,
        uint256 gasLimit,
        uint256 deadline,
        bytes calldata signature
    ) external nonReentrant returns (bytes memory result) {
        if (block.timestamp > deadline) revert Expired();
        uint256 n = nonce;
        bytes32 digest = hashExecute(n, target, value, data, gasLimit, deadline);
        if (!_verifyOwner(digest, signature)) revert BadSignature();
        nonce = n + 1;

        bool ok;
        (ok, result) = target.call{value: value, gas: gasLimit}(data);
        // If the callee received less than gasLimit (63/64 rule), less than gasLimit/63 is left here.
        if (gasleft() <= gasLimit / 63) revert InsufficientGas();
        if (!ok) {
            assembly ("memory-safe") {
                revert(add(result, 32), mload(result))
            }
        }
        emit Executed(n, target, value, keccak256(data));
    }

    /// @notice Replaces the owner key. Callable only through `execute` (signed by the current key).
    ///         The vault address, balances and allowance stay the same.
    function rotateOwnerKey(bytes calldata newPublicKey) external onlySelf {
        if (newPublicKey.length != PUBLIC_KEY_BYTES) revert BadPublicKey();
        bytes32 oldId = ownerKeyId;
        ownerKeyPointer = SSTORE2.write(newPublicKey);
        ownerKeyId = keccak256(newPublicKey);
        emit OwnerKeyRotated(oldId, ownerKeyId);
    }

    /// @notice Sets (or replaces) the single agent allowance. Callable only through `execute`.
    /// @param asset address(0) for ETH, otherwise an ERC-20 token (e.g. USDG)
    /// @param dailyLimit maximum spend per UTC day, in the asset's smallest unit
    /// @param durationDays 1..365; the allowance ends this many days from now
    function setAllowance(address agent, address asset, uint128 dailyLimit, uint256 durationDays)
        external
        onlySelf
    {
        if (agent == address(0) || dailyLimit == 0) revert BadAllowance();
        if (durationDays < MIN_ALLOWANCE_DAYS || durationDays > MAX_ALLOWANCE_DAYS) revert BadAllowance();
        uint64 expiry = uint64(block.timestamp + durationDays * 1 days);
        _allowance = Allowance({
            agent: agent,
            expiry: expiry,
            asset: asset,
            day: uint64(block.timestamp / 1 days),
            dailyLimit: dailyLimit,
            spentToday: 0
        });
        emit AllowanceSet(agent, asset, dailyLimit, expiry);
    }

    /// @notice Removes the agent allowance. Callable only through `execute`.
    function revokeAllowance() external onlySelf {
        address agent = _allowance.agent;
        delete _allowance;
        emit AllowanceRevoked(agent);
    }

    // ------------------------------------------------------------------ agent

    /// @notice Pays `amount` of the allowance asset to `to`. Only the allowance agent may call.
    function agentPay(address to, uint256 amount) external nonReentrant {
        Allowance storage a = _allowance;
        address agent = a.agent;
        if (msg.sender != agent || agent == address(0)) revert NotAgent();
        if (block.timestamp >= a.expiry) revert AllowanceExpired();

        uint64 today = uint64(block.timestamp / 1 days);
        uint256 spent = a.day == today ? a.spentToday : 0;
        uint256 limit = a.dailyLimit;
        if (spent + amount > limit) revert DailyLimitExceeded(amount, limit - spent);
        a.day = today;
        a.spentToday = uint128(spent + amount);

        address asset = a.asset;
        if (asset == address(0)) {
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert TransferFailed();
        } else {
            (bool ok, bytes memory ret) = asset.call(abi.encodeCall(IERC20Minimal.transfer, (to, amount)));
            if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || (ret.length == 0 && asset.code.length == 0)) {
                revert TransferFailed();
            }
        }
        emit AgentPayment(agent, to, asset, amount);
    }

    // ------------------------------------------------------------------ views & helpers

    function allowance() external view returns (Allowance memory a, uint256 remainingToday) {
        a = _allowance;
        if (a.agent == address(0) || block.timestamp >= a.expiry) return (a, 0);
        uint256 spent = a.day == uint64(block.timestamp / 1 days) ? a.spentToday : 0;
        remainingToday = a.dailyLimit - spent;
    }

    function ownerPublicKey() external view returns (bytes memory) {
        return SSTORE2.read(ownerKeyPointer);
    }

    function isOwnerKeyRegistered() public view returns (bool) {
        return verifier.isRegistered(ownerKeyId);
    }

    /// @notice Stores the expanded owner key in the verifier so owner actions cost far less gas.
    ///         Anyone may pay for it; it changes nothing about who controls the vault.
    function registerOwnerKey() external {
        verifier.register(SSTORE2.read(ownerKeyPointer));
    }

    function _verifyOwner(bytes32 digest, bytes calldata signature) internal view returns (bool) {
        bytes memory message = abi.encodePacked(digest);
        IMLDSA65Verifier v = verifier;
        bytes32 id = ownerKeyId;
        if (v.isRegistered(id)) return v.verifyRegistered(id, message, signature);
        return v.verify(SSTORE2.read(ownerKeyPointer), message, signature);
    }
}
