# sdk/: x402 payments from a Quorlock (PQVault) agent allowance

Agent AI bisa membayar API berbayar (HTTP 402) dari **agent allowance** vault: satu aset, limit harian, ada tanggal berakhir, dan bisa dicabut owner kapan saja. Kunci agent hanya kunci ECDSA biasa, jadi kalau bocor, kerugian maksimal = sisa limit hari itu.

```bash
npm install
```

## Client: `createPayingFetch`

```js
import { createPayingFetch } from 'quorlock-x402';   // atau './index.mjs'

const payingFetch = createPayingFetch({
  publicClient,                 // viem PublicClient
  walletClient,                 // viem WalletClient milik akun AGENT
  vault: '0xVAULT',
  allowList: ['0xMERCHANT'],    // wajib (atau allowAnyPayee: true secara eksplisit)
  maxPerPayment: parseEther('0.001'),
  maxTotal: parseEther('0.01'), // opsional: budget untuk instance ini
  onPayment: (p) => console.log('paid', p.amount, p.txHash),
});

const res = await payingFetch('https://api.example.com/quote');
```

Kalau server membalas 402, client:
1. memilih penawaran `pqvault-allowance` untuk chain yang sama;
2. menolak dengan `X402Error` jika payee tidak di allow-list (`PAYEE_NOT_ALLOWED`), harga di atas `maxPerPayment` (`OVER_CAP`), budget habis (`OVER_BUDGET`), akun bukan agent (`NOT_AGENT`), aset tidak cocok (`ASSET_MISMATCH`), allowance berakhir (`ALLOWANCE_EXPIRED`), atau sisa harian kurang (`ALLOWANCE_EXHAUSTED`);
3. memanggil `vault.agentPay(payTo, amount)` lalu menunggu receipt;
4. menandatangani bukti (EIP-191) dan mengulang request dengan header `X-PAYMENT`.

Body request harus bisa dikirim ulang (string/JSON, bukan stream).

## Server: `requirePayment`

```js
import express from 'express';
import { requirePayment, ETH } from 'quorlock-x402';

app.get('/quote',
  requirePayment({
    publicClient,
    payTo: '0xMERCHANT',
    asset: ETH,                       // atau alamat ERC-20, mis. USDG
    amount: parseEther('0.0001'),
    implementation: '0xIMPL',         // PQVaultFactory.implementation()
    maxTimeoutSeconds: 300,
  }),
  (req, res) => res.json({ data: '…', paidBy: req.x402.vault }),
);
```

Middleware `(req, res, next)` ini kompatibel dengan Express dan `node:http`. Server menerima pembayaran hanya jika:
- challenge sekali-pakai cocok dengan resource dan belum kedaluwarsa;
- tx hash belum pernah dipakai;
- tx sukses, dan pembayarnya **benar-benar PQVault**: code-nya sama persis dengan clone EIP-1167 dari implementation yang dikonfigurasi, sehingga event tidak bisa dipalsukan kontrak lain;
- ada event `AgentPayment` dari vault itu ke `payTo`, dengan aset yang cocok dan jumlah ≥ harga;
- pembayaran tidak lebih tua dari challenge;
- bukti ditandatangani oleh **agent yang membayar**, sehingga orang yang melihat tx hash di mempool tidak bisa mengklaimnya.

`MemoryStore` hanya cocok untuk satu proses. Untuk beberapa instance, pakai store bersama (Redis/DB) dengan antarmuka yang sama.

## Protokol

Format amplop **x402** (status 402, `accepts`, header `X-PAYMENT` / `X-PAYMENT-RESPONSE`) dengan skema sendiri, **`pqvault-allowance`**:

```jsonc
// 402 body
{ "x402Version": 1, "error": "...", "accepts": [{
  "scheme": "pqvault-allowance", "network": "eip155:46630",
  "maxAmountRequired": "100000000000000", "resource": "https://api/quote",
  "payTo": "0x…", "asset": "0x0000…0000", "maxTimeoutSeconds": 300,
  "extra": { "challenge": "uuid", "expiresAt": 1765000000 } }] }

// X-PAYMENT = base64(JSON)
{ "x402Version": 1, "scheme": "pqvault-allowance", "network": "eip155:46630",
  "payload": { "vault": "0x…", "txHash": "0x…", "challenge": "uuid", "signature": "0x…" } }
```

Ini **bukan** skema `exact` (EIP-3009) milik Coinbase, jadi facilitator x402 umum tidak akan memproses pembayaran ini. Server harus memakai `requirePayment` atau verifikasi yang setara.

## Demo lokal

```bash
# terminal 1: anvil, lalu deploy (lihat contracts/README.md), buat vault + allowance dengan ../signer
FACTORY=0x… PAY_TO=0xMERCHANT PRICE=0.001 RPC_URL=http://127.0.0.1:8545 node examples/x402-server.mjs
# terminal 2
AGENT_PRIVATE_KEY=0x… VAULT=0x… ALLOW=0xMERCHANT URL=http://localhost:4020/quote RPC_URL=http://127.0.0.1:8545 \
  node examples/agent-client.mjs
# → paid 1000000000000000 to 0x… in 0x…
# → 200 {"quote":102,"paidBy":"0x…","tx":"0x…"}
```

Test ada di `../signer/test/e2e.test.mjs`: 402 tanpa pembayaran, bayar lalu dapat resource, replay ditolak, front-run tx hash ditolak, allow-list, cap, limit harian, revoke.
