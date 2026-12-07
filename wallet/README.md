# wallet/: Fase 3, wallet satu file HTML

Wallet browser Quorlock (kontrak `PQVault`). Hasil build adalah **satu file** `dist/index.html` (~420 KB, ~135 KB gzip) yang berisi semua JS dan CSS. File ini bisa di-host statis, didownload, atau dibuka langsung dari disk.

> ⚠️ Prototype. Vault dan verifier ML-DSA-nya beta dan belum diaudit. Pakai dana testnet saja.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/index.html
```

## Fitur

| Bagian | Isi |
|---|---|
| Onboarding | *Create wallet* / *Restore from backup*; password ≥10 karakter; network testnet / mainnet beta / custom RPC; 2 checkbox persetujuan risiko |
| Penyimpanan | IndexedDB; seed ML-DSA-65 + kunci gas account dalam satu blob **scrypt (N=2¹⁷) + AES-256-GCM**. Identitas (public key, alamat gas) diautentikasi sebagai AAD |
| Gas account | Akun ECDSA terpisah, hanya membayar fee. Tampil saldo dan link faucet testnet |
| Vault | Buat vault (opsional: alamat verifier yang sudah ada, registrasi kunci), saldo ETH & USDG, link explorer, pindahkan ETH dari gas account, registrasi kunci |
| Send | ETH atau USDG → **Review** (digest, nonce, deadline, signature 3.309 byte yang dicek lokal, estimasi gas & fee) → *Sign and send* |
| Agent allowance | Agent, limit harian, aset, 1–365 hari → *Sign and set*; status sisa hari ini; *Revoke* |
| Rotasi kunci | Kunci baru disimpan terenkripsi **sebelum** transaksi dikirim. Kalau tab tertutup di tengah jalan, unlock berikutnya mengecek kunci mana yang dipakai vault on-chain |
| Activity | Event vault (kirim, token, allowance, rotasi, pembayaran agent, deposit) dengan link explorer |
| Settings | RPC kustom (chain ID dicek), alamat factory, token USDG, harga ETH manual (opsional, tidak pernah di-fetch), *Download backup*, *Lock*, *Remove from this device* |
| Keamanan | Auto-lock 15 menit; CSP ketat; tanpa akun, tanpa analytics, tanpa font/CDN eksternal |
| Mainnet beta | Peringatan + penolakan jika vault > 0,05 ETH atau allowance ETH > 0,05 ETH per hari |

Kode bersama dengan CLI: `../signer/lib` (digest, vault, chains, abi).

## Konfigurasi alamat kontrak

Isi `src/deployments.js` setelah deploy (`contracts/script/DeployVault.s.sol`):

```js
export const DEPLOYMENTS = { 46630: { factory: '0x…' } };
```

Tanpa itu, alamat factory bisa diisi di **Advanced** saat onboarding atau di **Settings**.

## Test UI (Chrome headless)

```bash
(cd ../contracts && forge build)
npm run build
npm test            # anvil + kontrak + Chrome; ~20 detik
SHOTS_DIR=./shots npm test   # sekaligus menyimpan screenshot
```

Test memakai Chrome/Edge yang sudah terpasang (`CHROME_PATH` untuk lokasi lain), lalu menjalankan: onboarding (persetujuan wajib), download backup (tanpa rahasia plaintext), isi gas account, simpan settings, buat + registrasi vault, isi vault, kirim ETH (preview digest & 3.309 byte), kirim USDG, set allowance, pembayaran agent tercermin di sisa harian, activity, revoke, rotasi kunci (kunci on-chain berganti dan kirim tetap jalan dengan kunci baru), backup baru cocok dengan kunci on-chain, lock / password salah / unlock, hapus dari device, restore dari backup.
