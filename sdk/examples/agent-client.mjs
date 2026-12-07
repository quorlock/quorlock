// Demo agent: calls a paid API and pays from the vault allowance, within its own limits.
//
// RPC_URL=... AGENT_PRIVATE_KEY=0x... VAULT=0x... ALLOW=0xPayee MAX_PER_PAYMENT=0.001 \
//   URL=http://localhost:4020/quote node examples/agent-client.mjs
import { createPublicClient, createWalletClient, http, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { createPayingFetch } from '../index.mjs';

const env = (k, d) => process.env[k] ?? d ?? (() => { throw new Error(`set ${k}`); })();
const transport = http(env('RPC_URL', 'https://rpc.testnet.chain.robinhood.com/rpc'));
const publicClient = createPublicClient({ transport });
const chain = { id: await publicClient.getChainId(), name: 'chain', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [] } } };
const walletClient = createWalletClient({ account: privateKeyToAccount(env('AGENT_PRIVATE_KEY')), chain, transport });

const payingFetch = createPayingFetch({
  publicClient,
  walletClient,
  vault: env('VAULT'),
  allowList: env('ALLOW').split(','),
  maxPerPayment: parseEther(env('MAX_PER_PAYMENT', '0.001')), // asset units; use parseUnits(…, 6) for USDG
  onPayment: (p) => console.error(`paid ${p.amount} to ${p.payTo} in ${p.txHash}`),
});

const res = await payingFetch(env('URL', 'http://localhost:4020/quote'));
console.log(res.status, await res.text());
