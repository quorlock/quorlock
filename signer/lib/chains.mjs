import { defineChain, parseEther } from 'viem';

export const robinhoodTestnet = defineChain({
  id: 46630,
  name: 'Robinhood Chain Testnet',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com/rpc'] } },
  blockExplorers: { default: { name: 'Explorer', url: 'https://explorer.testnet.chain.robinhood.com' } },
  testnet: true,
});

export const robinhoodMainnet = defineChain({
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.mainnet.chain.robinhood.com'] } },
  blockExplorers: { default: { name: 'Blockscout', url: 'https://robinhoodchain.blockscout.com' } },
});

export const TESTNET_USDG = '0x7E955252E15c84f5768B83c41a71F9eba181802F';
export const FAUCET_URL = 'https://faucet.testnet.chain.robinhood.com';

/** Mainnet is a beta: the tools refuse to hold or allow more than this per vault. */
export const MAINNET_BETA_CAP_WEI = parseEther('0.05');

export const KNOWN_CHAINS = { [robinhoodTestnet.id]: robinhoodTestnet, [robinhoodMainnet.id]: robinhoodMainnet };

export function chainFor(id, rpcUrl) {
  const known = KNOWN_CHAINS[id];
  if (known) return known;
  return defineChain({
    id,
    name: `Chain ${id}`,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
}

export function isMainnetBeta(chainId) {
  return Number(chainId) === robinhoodMainnet.id;
}
