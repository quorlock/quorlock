// Wire format shared by the x402 client (payingFetch) and server (requirePayment).
//
// This uses the x402 envelope (HTTP 402 + `accepts` + X-PAYMENT / X-PAYMENT-RESPONSE headers)
// with its own scheme, "pqvault-allowance": the agent pays on-chain with PQVault.agentPay from its
// daily allowance, then proves the payment with the transaction hash plus an ECDSA signature by
// the agent over the server's one-time challenge. It is NOT the Coinbase "exact" (EIP-3009)
// scheme, so generic x402 facilitators will not settle it.
import { getAddress, parseAbi } from 'viem';

export const X402_VERSION = 1;
export const SCHEME = 'pqvault-allowance';
export const ETH = '0x0000000000000000000000000000000000000000';

export const vaultAbi = parseAbi([
  'function agentPay(address to, uint256 amount)',
  'function allowance() view returns ((address agent, uint64 expiry, address asset, uint64 day, uint128 dailyLimit, uint128 spentToday) a, uint256 remainingToday)',
  'event AgentPayment(address indexed agent, address indexed to, address indexed asset, uint256 amount)',
  'error NotAgent()',
  'error AllowanceExpired()',
  'error DailyLimitExceeded(uint256 requested, uint256 remaining)',
  'error TransferFailed()',
  'error Reentrancy()',
]);

export const networkId = (chainId) => `eip155:${Number(chainId)}`;

/** Runtime code of an EIP-1167 clone of `implementation` (how PQVaultFactory deploys vaults). */
export function cloneRuntimeCode(implementation) {
  return `0x363d3d373d3d3d363d73${getAddress(implementation).slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`;
}

/** The text the agent signs (EIP-191) to bind its payment to one challenge and resource. */
export function proofMessage({ network, resource, challenge, txHash }) {
  return [`x402 ${SCHEME}`, `network: ${network}`, `resource: ${resource}`, `challenge: ${challenge}`, `tx: ${txHash}`].join('\n');
}

export function encodeHeader(obj) {
  return btoa(JSON.stringify(obj));
}

export function decodeHeader(value) {
  return JSON.parse(atob(value));
}

export class X402Error extends Error {
  /**
   * @param {string} message
   * @param {string} code  UNSUPPORTED | PAYEE_NOT_ALLOWED | OVER_CAP | OVER_BUDGET | NOT_AGENT |
   *                       ASSET_MISMATCH | ALLOWANCE_EXPIRED | ALLOWANCE_EXHAUSTED | PAYMENT_FAILED
   */
  constructor(message, code, details) {
    super(message);
    this.name = 'X402Error';
    this.code = code;
    this.details = details;
  }
}
