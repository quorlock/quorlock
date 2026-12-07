import { parseAbi } from 'viem';

export const vaultAbi = parseAbi([
  'function nonce() view returns (uint256)',
  'function verifier() view returns (address)',
  'function ownerKeyId() view returns (bytes32)',
  'function ownerPublicKey() view returns (bytes)',
  'function isOwnerKeyRegistered() view returns (bool)',
  'function hashExecute(uint256 nonce, address target, uint256 value, bytes data, uint256 gasLimit, uint256 deadline) view returns (bytes32)',
  'function execute(address target, uint256 value, bytes data, uint256 gasLimit, uint256 deadline, bytes signature) returns (bytes)',
  'function rotateOwnerKey(bytes newPublicKey)',
  'function setAllowance(address agent, address asset, uint128 dailyLimit, uint256 durationDays)',
  'function revokeAllowance()',
  'function agentPay(address to, uint256 amount)',
  'function allowance() view returns ((address agent, uint64 expiry, address asset, uint64 day, uint128 dailyLimit, uint128 spentToday) a, uint256 remainingToday)',
  'function registerOwnerKey()',
  'event Executed(uint256 indexed nonce, address indexed target, uint256 value, bytes32 dataHash)',
  'event OwnerKeyRotated(bytes32 indexed oldKeyId, bytes32 indexed newKeyId)',
  'event AllowanceSet(address indexed agent, address indexed asset, uint256 dailyLimit, uint256 expiry)',
  'event AllowanceRevoked(address indexed agent)',
  'event AgentPayment(address indexed agent, address indexed to, address indexed asset, uint256 amount)',
  'error AlreadyInitialized()',
  'error BadPublicKey()',
  'error Expired()',
  'error BadSignature()',
  'error InsufficientGas()',
  'error OnlySelf()',
  'error NotAgent()',
  'error AllowanceExpired()',
  'error DailyLimitExceeded(uint256 requested, uint256 remaining)',
  'error BadAllowance()',
  'error TransferFailed()',
  'error Reentrancy()',
]);

export const factoryAbi = parseAbi([
  'function implementation() view returns (address)',
  'function defaultVerifier() view returns (address)',
  'function createVault(bytes publicKey, bytes32 salt, address verifierOverride) returns (address)',
  'function predictVault(bytes publicKey, bytes32 salt, address verifierOverride) view returns (address)',
  'event VaultCreated(address indexed vault, bytes32 indexed keyId, address indexed verifier, bytes32 salt)',
  'error CreateFailed()',
]);

export const verifierAbi = parseAbi([
  'function verify(bytes publicKey, bytes message, bytes signature) pure returns (bool)',
  'function register(bytes publicKey) returns (bytes32)',
  'function isRegistered(bytes32 keyId) view returns (bool)',
  'function verifyRegistered(bytes32 keyId, bytes message, bytes signature) view returns (bool)',
]);
