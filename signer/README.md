# signer/: Fase 2, CLI `pqvault` + library

Membuat kunci ML-DSA-65, menyimpannya terenkripsi, menandatangani aksi owner PQVault, lalu mengirimnya lewat gas account (ECDSA) atau relayer.

> ⚠️ Beta, belum diaudit. Pakai dana testnet saja.

```bash
npm install
node sign.mjs help
```

## Konsep

- **Owner key (ML-DSA-65)**: hanya dipakai untuk menandatangani. Disimpan sebagai *seed* 32 byte yang dienkripsi **scrypt (N=2¹⁷, r=8, p=1) + AES-256-GCM**. Header file (public key, parameter KDF) ikut diautentikasi, jadi isi file tidak bisa ditukar diam-diam.
- **Gas account (ECDSA)**: `GAS_PRIVATE_KEY`. Hanya membayar gas dan tidak bisa memindahkan dana vault. Chain hanya menerima fee dari akun ECDSA.
- **Digest** dihitung lokal **dan** dicocokkan dengan `vault.hashExecute` sebelum menandatangani. Kalau alamat vault atau chain salah, proses berhenti sebelum ada yang ditandatangani.
- Signature dicek lokal dulu sebelum gas dipakai.
- Kunci tidak bisa dipulihkan tanpa file keystore **dan** password. Simpan backup.

## Contoh (testnet)

```bash
export RPC_URL=https://rpc.testnet.chain.robinhood.com/rpc
export GAS_PRIVATE_KEY=0x...        # gas account testnet, isi dari faucet
export FACTORY=0x...                # dari contracts/script/DeployVault.s.sol

node sign.mjs keygen --out owner.key --pk-out owner.pk
node sign.mjs create-vault --key owner.key --register          # --register ≈ 25 jt gas, sekali
node sign.mjs fund --vault 0xVAULT --value 0.01
node sign.mjs send --key owner.key --vault 0xVAULT --to 0xBOB --value 0.001
node sign.mjs send-token --key owner.key --vault 0xVAULT --token 0x7E955252E15c84f5768B83c41a71F9eba181802F --to 0xBOB --amount 1
node sign.mjs allowance-set --key owner.key --vault 0xVAULT --agent 0xAGENT --asset eth --daily 0.001 --days 30
node sign.mjs allowance-revoke --key owner.key --vault 0xVAULT
node sign.mjs keygen --out next.key && node sign.mjs rotate --key owner.key --new-key next.key --vault 0xVAULT --register
node sign.mjs info --vault 0xVAULT
```

**Relayer:** tambahkan `--relay-only --out action.json` ke aksi owner mana pun. Pihak lain lalu mengirimnya dengan `node sign.mjs relay --payload action.json` memakai gas account mereka. Relayer tidak bisa mengubah isi aksi, dan payload yang sama tidak bisa dipakai dua kali.

**Manual (dengan `ExecuteVault.s.sol`):** `node sign.mjs sign-digest --key owner.key --digest 0x… --out sig.txt`.

Password diambil dari `PQ_PASSWORD`. Kalau tidak di-set, CLI menanyakannya di terminal (input disembunyikan).

**Mainnet beta (chain 4663):** CLI menolak `fund` yang membuat saldo vault melebihi 0,05 ETH, dan menolak allowance ETH di atas 0,05 ETH per hari. Batas ini ditegakkan di tool, bukan di kontrak.

## Library

```js
import { connect, prepareAction, signAction, submitAction, transferEthParams } from './lib/vault.mjs';
import { decryptSeed } from './lib/keystore.mjs';

const { publicClient, walletClient } = await connect({ rpcUrl, privateKey: gasKey });
const seed = await decryptSeed(keystoreJson, password);
const action = await prepareAction(publicClient, transferEthParams(vault, to, 10n ** 15n));
const receipt = await submitAction(walletClient, publicClient, signAction(action, seed));
```

| File | Isi |
|---|---|
| `lib/digest.mjs` | `executeDigest` (identik dengan `PQVault.hashExecute`), `signDigest`, `verifyDigest` |
| `lib/keystore.mjs` | `encryptSeed` / `decryptSeed` (noble, jalan juga di browser) |
| `lib/vault.mjs` | connect, prepare/sign/submit, builder aksi, create/register/fund, info, `explainError` |
| `lib/chains.mjs` | Robinhood Chain testnet (46630) / mainnet (4663), USDG testnet, cap beta |
| `ffi.mjs` | helper untuk test Foundry (seed deterministik, **hanya untuk test**) |

## Test

```bash
(cd ../contracts && forge build)   # butuh artefak kontrak
(cd ../sdk && npm install)
npm test                            # anvil lokal + kontrak + CLI + x402, ~1 menit
```

Yang diuji: digest == `hashExecute` (5 kombinasi acak); keystore round-trip, password salah, header ditukar; keygen tidak menimpa file; create-vault idempoten; send dengan kunci belum teregistrasi lalu teregistrasi; send-token sesuai desimal; relay oleh akun lain dan replay ditolak; password salah ditolak sebelum ada yang dikirim; x402 (lihat `../sdk`); rotasi kunci (kunci lama ditolak, kunci baru jalan).
