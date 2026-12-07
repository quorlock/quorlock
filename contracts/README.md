# contracts/: Fase 1 (Foundry)

Vault smart account yang kunci pemiliknya **ML-DSA-65** (FIPS 204, NIST level 3). Signature diverifikasi **on-chain oleh kontrak**, tanpa precompile dan tanpa oracle.

> ⚠️ Beta, belum diaudit. Pakai dana testnet saja.

## Isi

| File | Fungsi |
|---|---|
| `src/lib/KeccakF.sol` | Permutasi Keccak-f[1600] dalam Yul, **di-generate** oleh `tools/gen-keccak.mjs` |
| `src/lib/Shake.sol` | SHAKE128 / SHAKE256 (FIPS 202) di memory |
| `src/lib/MLDSA65.sol` | Verifikasi ML-DSA-65: NTT, decode pk/sig, SampleInBall, ExpandA, UseHint, w1Encode |
| `src/lib/SSTORE2.sol` | Simpan bytes sebagai contract code (murah dibaca) |
| `src/MLDSA65Verifier.sol` | Verifier bersama + registry kunci ter-ekspansi (`register`, `verifyRegistered`) |
| `src/PQVault.sol` | Vault: `execute`, rotasi kunci, agent allowance, `agentPay` |
| `src/PQVaultFactory.sol` | Clone EIP-1167 via CREATE2, alamat deterministik |
| `script/DeployVault.s.sol` | Deploy verifier + factory (+ vault opsional) |
| `script/ExecuteVault.s.sol` | Cetak digest untuk ditandatangani, lalu kirim aksi yang sudah ditandatangani |

## Cara kerja

1. Owner menandatangani digest 32-byte:
   `keccak256(abi.encode(EXECUTE_TYPEHASH, chainId, vault, nonce, target, value, keccak256(data), gasLimit, deadline))`
   dengan ML-DSA-65 (pure mode, context kosong, message = 32 byte digest).
2. Siapa pun boleh submit `execute(...)`: relayer atau gas account owner sendiri. Yang submit membayar gas.
3. Vault memverifikasi signature terhadap public key yang tersimpan sebagai contract code (SSTORE2).
4. Call dijalankan dengan gas **persis** `gasLimit` yang ditandatangani, lalu nonce naik.
   - Jika relayer mengirim gas terlalu sedikit sehingga call kehabisan gas → `InsufficientGas` (seluruh tx revert).
   - Jika call di dalamnya revert → seluruh tx revert, nonce **tidak** terpakai, signature bisa dicoba lagi sampai deadline.

Aksi admin (`setAllowance`, `revokeAllowance`, `rotateOwnerKey`) hanya bisa dipanggil oleh vault itu sendiri, jadi owner menjalankannya lewat `execute(target = vault, data = ...)`.

### Dua jalur verifikasi

| Jalur | Isi | Kapan |
|---|---|---|
| **Kunci mentah** | Â di-ekspansi dari ρ dengan SHAKE128 setiap kali (150 permutasi Keccak) | default |
| **Kunci teregistrasi** | `register(pk)` menghitung tr, NTT(t1·2^d), dan Â **on-chain dari pk**, lalu menyimpannya sebagai 2 chunk code (27.712 byte) | setelah siapa pun memanggil `register` / `vault.registerOwnerKey()` |

Registrasi tidak memberi kuasa apa pun: data ekspansi selalu dihitung kontrak dari public key, bukan dikirim oleh pemanggil.

## Biaya gas (hasil `forge test --gas-report`)

| Aksi | Gas |
|---|---|
| Aksi owner, kunci teregistrasi (`execute`) | **~4,0 jt** (+ ~75 rb calldata/base tx) |
| Aksi owner, kunci belum teregistrasi | ~21,5 jt |
| Registrasi kunci (`register`) | ~24,4 jt (sekali per kunci) |
| Rotasi kunci owner | ~4,5 jt (+ registrasi kunci baru jika diinginkan) |
| Buat vault (`createVault`) | ~0,64 jt |
| Pembayaran agent dalam allowance (`agentPay`) | ~30–53 rb |

Biaya ≈ gas × gas price. Contoh: 4,1 jt gas × 0,02 gwei = 0,000082 ETH.
Semua angka di bawah batas 32 jt gas per transaksi di chain berbasis Arbitrum Nitro.

**Batasan yang diketahui:** Keccak-f dalam EVM ~86 rb gas per permutasi, sehingga jalur kunci mentah dan registrasi mahal. Optimasi berikutnya: unroll Keccak lebih jauh dan NTT berbasis Montgomery.

## Test (46 test, termasuk 1 fuzz × 32 run)

Test memakai **signature asli** dari `@noble/post-quantum` lewat `vm.ffi` (`../signer/ffi.mjs`), jadi Node.js wajib ada.

```bash
cd ../signer && npm install      # sekali
cd ../contracts
forge test                       # semua
forge test -vv --match-contract ProfileTest   # gas per blok (Keccak, NTT, ...)
forge test --gas-report
```

Yang diuji: SHAKE vs noble (termasuk padding tepi), verifikasi valid, pesan/kunci/c̃/z/hint yang dirusak, panjang salah, registrasi + idempotensi, replay, relayer mengubah value/target/data/gas/deadline, deadline lewat, nonce masa depan, chain ID lain, signature untuk vault lain, revert di dalam call (nonce tetap), relayer kurang gas, rotasi kunci (alamat sama, kunci lama ditolak), allowance ETH & ERC-20, limit harian, reset tengah malam UTC, kedaluwarsa, revoke, hanya agent, hanya self, batas durasi 1–365 hari, prediksi alamat factory, front-run dengan verifier jahat, tidak bisa initialize ulang, plus fuzz: pesan acak valid & flip 1 bit di posisi acak ditolak.

## Deploy ke testnet

```bash
cp .env.example .env   # isi PRIVATE_KEY gas account testnet
source .env

# 1) verifier + factory
forge script script/DeployVault.s.sol --rpc-url $RPC_URL --broadcast --slow

# 2) vault untuk public key (file berisi 0x-hex 1952 byte), opsional registrasi kunci
FACTORY=0x... PK_FILE=owner.pk REGISTER_KEY=true \
  forge script script/DeployVault.s.sol --rpc-url $RPC_URL --broadcast --slow --gas-estimate-multiplier 130

# 3) aksi owner: cetak digest → tanda tangani → kirim
VAULT=0x... TARGET=0x... VALUE=1000000000000000 forge script script/ExecuteVault.s.sol --rpc-url $RPC_URL
#    tanda tangani digest dengan kunci ML-DSA-65 owner (signer Fase 2), simpan hex ke sig.txt
VAULT=0x... TARGET=0x... VALUE=1000000000000000 DEADLINE=<dari langkah sebelumnya> SIG_FILE=sig.txt \
  forge script script/ExecuteVault.s.sol --rpc-url $RPC_URL --broadcast
```

Untuk eksperimen testnet saja, signature bisa dibuat dengan helper test:
`node ../signer/ffi.mjs keygen <seed32>` dan `node ../signer/ffi.mjs sign <seed32> <digest>`.
Seed yang dipakai di sini **bukan** cara menyimpan kunci yang aman. Signer yang benar dibuat di Fase 2.

## Regenerasi Keccak

```bash
node tools/gen-keccak.mjs > src/lib/KeccakF.sol
```
