// Client side of x402 for PQVault agents: a fetch() that pays HTTP 402 responses from the vault's
// agent allowance, within limits the caller sets.
import { getAddress, isAddressEqual } from 'viem';
import {
  decodeHeader,
  encodeHeader,
  networkId,
  proofMessage,
  SCHEME,
  vaultAbi,
  X402_VERSION,
  X402Error,
} from './protocol.mjs';

/**
 * @param {object} o
 * @param {import('viem').PublicClient} o.publicClient
 * @param {import('viem').WalletClient} o.walletClient   wallet client of the AGENT account (ECDSA)
 * @param {`0x${string}`} o.vault                         PQVault that granted the allowance
 * @param {bigint} o.maxPerPayment                        refuse any single payment above this (asset units)
 * @param {string[]} [o.allowList]                        payees the agent may pay; required unless allowAnyPayee
 * @param {boolean} [o.allowAnyPayee=false]
 * @param {bigint} [o.maxTotal]                           optional budget for this payingFetch instance
 * @param {typeof fetch} [o.fetch]
 * @param {(p: object) => void} [o.onPayment]            called after every payment
 * @returns {(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>}
 */
export function createPayingFetch(o) {
  const { publicClient, walletClient, onPayment } = o;
  if (!publicClient || !walletClient?.account) throw new Error('publicClient and an agent walletClient are required');
  if (typeof o.maxPerPayment !== 'bigint' || o.maxPerPayment <= 0n) throw new Error('maxPerPayment (bigint > 0) is required');
  if (!o.allowAnyPayee && !(o.allowList?.length > 0)) {
    throw new Error('allowList is required (or set allowAnyPayee: true explicitly)');
  }
  const vault = getAddress(o.vault);
  const allow = (o.allowList ?? []).map(getAddress);
  const f = o.fetch ?? globalThis.fetch;
  let spent = 0n;

  return async function payingFetch(input, init = {}) {
    const retryInput = input instanceof Request ? input.clone() : input;
    const res = await f(input, init);
    if (res.status !== 402) return res;

    let body;
    try {
      body = await res.clone().json();
    } catch {
      return res; // not an x402 response
    }
    const network = networkId(await publicClient.getChainId());
    const req = body?.accepts?.find((a) => a.scheme === SCHEME && a.network === network);
    if (!req) throw new X402Error(`no "${SCHEME}" payment option for ${network}`, 'UNSUPPORTED', body);

    const amount = BigInt(req.maxAmountRequired);
    const payTo = getAddress(req.payTo);
    const asset = getAddress(req.asset);
    if (!o.allowAnyPayee && !allow.some((a) => isAddressEqual(a, payTo))) {
      throw new X402Error(`payee ${payTo} is not on the allow-list`, 'PAYEE_NOT_ALLOWED', req);
    }
    if (amount > o.maxPerPayment) {
      throw new X402Error(`price ${amount} is above maxPerPayment ${o.maxPerPayment}`, 'OVER_CAP', req);
    }
    if (o.maxTotal !== undefined && spent + amount > o.maxTotal) {
      throw new X402Error(`budget exhausted (${spent} of ${o.maxTotal} spent)`, 'OVER_BUDGET', req);
    }

    const [allowance, remaining] = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'allowance' });
    const agent = walletClient.account.address;
    if (!isAddressEqual(allowance.agent, agent)) throw new X402Error('this account is not the vault agent', 'NOT_AGENT', req);
    if (!isAddressEqual(allowance.asset, asset)) {
      throw new X402Error(`server wants asset ${asset}, the allowance is for ${allowance.asset}`, 'ASSET_MISMATCH', req);
    }
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (allowance.expiry <= now) throw new X402Error('the allowance has ended', 'ALLOWANCE_EXPIRED', req);
    if (amount > remaining) throw new X402Error(`only ${remaining} left today`, 'ALLOWANCE_EXHAUSTED', req);

    // Pay on-chain from the vault's allowance.
    spent += amount; // reserve before the await, so concurrent calls cannot overspend the budget
    let txHash;
    try {
      const { request } = await publicClient.simulateContract({
        address: vault,
        abi: vaultAbi,
        functionName: 'agentPay',
        args: [payTo, amount],
        account: walletClient.account,
      });
      txHash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      if (receipt.status !== 'success') throw new Error(`agentPay reverted (${txHash})`);
    } catch (e) {
      if (!txHash) spent -= amount;
      throw new X402Error(`payment failed: ${e.shortMessage ?? e.message}`, 'PAYMENT_FAILED', { req, txHash });
    }

    const signature = await walletClient.signMessage({
      account: walletClient.account,
      message: proofMessage({ network, resource: req.resource, challenge: req.extra?.challenge, txHash }),
    });
    const header = encodeHeader({
      x402Version: X402_VERSION,
      scheme: SCHEME,
      network,
      payload: { vault, txHash, challenge: req.extra?.challenge, signature },
    });

    const headers = new Headers(init.headers ?? (retryInput instanceof Request ? retryInput.headers : undefined));
    headers.set('X-PAYMENT', header);
    const paid = await f(retryInput, { ...init, headers });

    let settlement;
    const h = paid.headers.get('X-PAYMENT-RESPONSE');
    if (h) {
      try {
        settlement = decodeHeader(h);
      } catch {
        /* ignore malformed header */
      }
    }
    onPayment?.({ txHash, amount, asset, payTo, resource: req.resource, status: paid.status, settlement });
    return paid;
  };
}
