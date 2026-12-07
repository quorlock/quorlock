// Demo paid API: GET /quote costs PRICE per request, paid from a PQVault agent allowance.
//
// RPC_URL=... FACTORY=0x... PAY_TO=0x... PRICE=0.0001 [ASSET=eth|0xToken] [PORT=4020] node examples/x402-server.mjs
import express from 'express';
import { createPublicClient, erc20Abi, getAddress, http, parseAbi, parseUnits } from 'viem';
import { ETH, requirePayment } from '../index.mjs';

const env = (k, d) => process.env[k] ?? d ?? (() => { throw new Error(`set ${k}`); })();
const publicClient = createPublicClient({ transport: http(env('RPC_URL', 'https://rpc.testnet.chain.robinhood.com/rpc')) });

const implementation = await publicClient.readContract({
  address: getAddress(env('FACTORY')),
  abi: parseAbi(['function implementation() view returns (address)']),
  functionName: 'implementation',
});
const assetArg = env('ASSET', 'eth');
const asset = assetArg.toLowerCase() === 'eth' ? ETH : getAddress(assetArg);
const decimals = asset === ETH ? 18 : await publicClient.readContract({ address: asset, abi: erc20Abi, functionName: 'decimals' });

const app = express();
app.get('/', (_req, res) => res.json({ paid: ['/quote'], free: ['/'] }));
app.get(
  '/quote',
  requirePayment({
    publicClient,
    payTo: env('PAY_TO'),
    asset,
    amount: parseUnits(env('PRICE', '0.0001'), decimals),
    implementation,
    description: 'A fresh quote, one per payment',
  }),
  (req, res) => res.json({ quote: Math.round(1000 + Math.random() * 100) / 10, paidBy: req.x402.vault, tx: req.x402.txHash }),
);
const port = Number(env('PORT', '4020'));
app.listen(port, () => console.log(`x402 demo on http://localhost:${port}/quote`));
