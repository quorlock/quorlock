// Server side of x402 for PQVault payments: middleware that answers 402 with a one-time challenge
// and accepts the request once a matching on-chain agentPay is proven.
// Works with Express and plain node:http ((req, res, next) signature).
import { decodeEventLog, getAddress, isAddressEqual } from 'viem';
import {
  cloneRuntimeCode,
  decodeHeader,
  encodeHeader,
  ETH,
  networkId,
  proofMessage,
  SCHEME,
  vaultAbi,
  X402_VERSION,
} from './protocol.mjs';

/** In-memory challenge and replay store. Use a shared store (Redis, DB) with several instances. */
export class MemoryStore {
  constructor() {
    this.challenges = new Map();
    this.usedTx = new Set();
  }
  /** @returns {boolean} false if the tx hash was already claimed */
  claimTx(hash) {
    const k = hash.toLowerCase();
    if (this.usedTx.has(k)) return false;
    this.usedTx.add(k);
    return true;
  }
  releaseTx(hash) {
    this.usedTx.delete(hash.toLowerCase());
  }
  sweep(now) {
    for (const [k, c] of this.challenges) if (c.expiresAt < now) this.challenges.delete(k);
  }
}

/**
 * @param {object} o
 * @param {import('viem').PublicClient} o.publicClient
 * @param {`0x${string}`} o.payTo                  who gets paid
 * @param {bigint} o.amount                        price per request, in asset units
 * @param {`0x${string}`} [o.asset=ETH]            ERC-20 address, or the zero address for ETH
 * @param {`0x${string}`|`0x${string}`[]} o.implementation  PQVault implementation(s) payments may come from
 * @param {string} [o.description]
 * @param {string} [o.mimeType='application/json']
 * @param {number} [o.maxTimeoutSeconds=300]       how long a challenge stays valid
 * @param {(req) => string} [o.resource]           canonical URL of the request (default from Host + URL)
 * @param {MemoryStore} [o.store]
 */
export function requirePayment(o) {
  const { publicClient } = o;
  const payTo = getAddress(o.payTo);
  const asset = getAddress(o.asset ?? ETH);
  const amount = BigInt(o.amount);
  const impls = [o.implementation].flat().map((a) => cloneRuntimeCode(a));
  const timeout = o.maxTimeoutSeconds ?? 300;
  const store = o.store ?? new MemoryStore();
  const resourceOf = o.resource ?? ((req) => `${req.protocol ?? 'http'}://${req.headers.host}${req.originalUrl ?? req.url}`);
  let network;
  const getNetwork = async () => (network ??= networkId(await publicClient.getChainId()));

  async function challenge(req, res, error) {
    const now = Math.floor(Date.now() / 1000);
    store.sweep(now);
    const id = crypto.randomUUID();
    const resource = resourceOf(req);
    store.challenges.set(id, { resource, issuedAt: now, expiresAt: now + timeout, used: false });
    const body = {
      x402Version: X402_VERSION,
      error,
      accepts: [
        {
          scheme: SCHEME,
          network: await getNetwork(),
          maxAmountRequired: amount.toString(),
          resource,
          description: o.description ?? '',
          mimeType: o.mimeType ?? 'application/json',
          payTo,
          maxTimeoutSeconds: timeout,
          asset,
          extra: { challenge: id, expiresAt: now + timeout },
        },
      ],
    };
    res.statusCode = 402;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  }

  /** @returns {Promise<{ok: true, info: object} | {ok: false, error: string}>} */
  async function verify(req, header) {
    let p;
    try {
      p = decodeHeader(header);
    } catch {
      return { ok: false, error: 'malformed X-PAYMENT header' };
    }
    const net = await getNetwork();
    if (p?.x402Version !== X402_VERSION || p.scheme !== SCHEME || p.network !== net) {
      return { ok: false, error: 'unsupported payment scheme or network' };
    }
    const { vault: vaultRaw, txHash, challenge: chId, signature } = p.payload ?? {};
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash ?? '') || typeof signature !== 'string') {
      return { ok: false, error: 'malformed payment payload' };
    }
    const ch = store.challenges.get(chId);
    const now = Math.floor(Date.now() / 1000);
    if (!ch || ch.used || ch.expiresAt < now) return { ok: false, error: 'unknown, used or expired challenge' };
    const resource = resourceOf(req);
    if (ch.resource !== resource) return { ok: false, error: 'challenge was issued for another resource' };
    ch.used = true; // one attempt per challenge
    if (!store.claimTx(txHash)) return { ok: false, error: 'payment already used' };

    try {
      const vault = getAddress(vaultRaw);
      let receipt;
      try {
        receipt = await publicClient.getTransactionReceipt({ hash: txHash });
      } catch {
        throw new Error('transaction not found');
      }
      if (receipt.status !== 'success') throw new Error('transaction failed');

      const code = (await publicClient.getCode({ address: vault }))?.toLowerCase();
      if (!impls.includes(code)) throw new Error('payer is not a recognised PQVault');

      let payment;
      for (const log of receipt.logs) {
        if (!isAddressEqual(log.address, vault)) continue;
        try {
          const ev = decodeEventLog({ abi: vaultAbi, data: log.data, topics: log.topics });
          if (
            ev.eventName === 'AgentPayment' &&
            isAddressEqual(ev.args.to, payTo) &&
            isAddressEqual(ev.args.asset, asset) &&
            ev.args.amount >= amount
          ) {
            payment = ev.args;
            break;
          }
        } catch {
          /* other event */
        }
      }
      if (!payment) throw new Error('no matching AgentPayment in the transaction');

      const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
      if (Number(block.timestamp) < ch.issuedAt - 60) throw new Error('payment is older than the challenge');

      const valid = await publicClient.verifyMessage({
        address: payment.agent,
        message: proofMessage({ network: net, resource, challenge: chId, txHash }),
        signature,
      });
      if (!valid) throw new Error('proof is not signed by the paying agent');

      return {
        ok: true,
        info: { txHash, vault, agent: payment.agent, amount: payment.amount, asset, payTo, network: net, resource },
      };
    } catch (e) {
      // A failed proof does not burn the tx: the real payer may still claim it with a fresh challenge.
      store.releaseTx(txHash);
      return { ok: false, error: e.message };
    }
  }

  return async function x402(req, res, next) {
    try {
      const header = req.headers['x-payment'];
      if (!header) return await challenge(req, res, 'X-PAYMENT header is required');
      const r = await verify(req, header);
      if (!r.ok) return await challenge(req, res, r.error);
      req.x402 = r.info;
      res.setHeader(
        'X-PAYMENT-RESPONSE',
        encodeHeader({ success: true, txHash: r.info.txHash, network: r.info.network, payer: r.info.vault, amount: r.info.amount.toString() }),
      );
      next();
    } catch (e) {
      next(e);
    }
  };
}
