// Network presets and client construction.
import { createPublicClient, createWalletClient, http, zeroAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { chainFor, robinhoodMainnet, robinhoodTestnet, TESTNET_USDG, FAUCET_URL } from '../../signer/lib/chains.mjs';
import { DEPLOYMENTS } from './deployments.js';

export const PRESETS = {
  testnet: {
    label: 'Robinhood Chain testnet',
    chainId: robinhoodTestnet.id,
    rpcUrl: robinhoodTestnet.rpcUrls.default.http[0],
    explorer: robinhoodTestnet.blockExplorers.default.url,
    faucet: FAUCET_URL,
    usdg: TESTNET_USDG,
  },
  mainnet: {
    label: 'Robinhood Chain mainnet (0.05 ETH cap)',
    chainId: robinhoodMainnet.id,
    rpcUrl: robinhoodMainnet.rpcUrls.default.http[0],
    explorer: robinhoodMainnet.blockExplorers.default.url,
    faucet: null,
    usdg: null,
  },
  custom: { label: 'Custom RPC', chainId: null, rpcUrl: '', explorer: null, faucet: null, usdg: null },
};

/** Default network settings for a new wallet. */
export function defaultNetwork(kind, rpcOverride) {
  const p = PRESETS[kind];
  const d = DEPLOYMENTS[p.chainId] ?? {};
  return {
    kind,
    rpcUrl: rpcOverride || p.rpcUrl,
    chainId: p.chainId,
    explorer: p.explorer,
    faucet: p.faucet,
    usdg: p.usdg ?? d.usdg ?? null,
    factory: d.factory ?? null,
  };
}

/** Reads the chain id from the RPC and checks it matches the preset. */
export async function probe(rpcUrl, expectedChainId) {
  const id = await createPublicClient({ transport: http(rpcUrl) }).getChainId();
  if (expectedChainId && id !== expectedChainId) throw new Error(`RPC is chain ${id}, expected ${expectedChainId}.`);
  return id;
}

export function clients(net, gasKey) {
  const chain = chainFor(net.chainId, net.rpcUrl);
  const transport = http(net.rpcUrl);
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = gasKey ? createWalletClient({ chain, transport, account: privateKeyToAccount(gasKey) }) : undefined;
  return { chain, publicClient, walletClient };
}

export const explorerAddr = (net, a) => (net.explorer ? `${net.explorer}/address/${a}` : null);
export const explorerTx = (net, h) => (net.explorer ? `${net.explorer}/tx/${h}` : null);
export const isEth = (a) => !a || a === zeroAddress;
