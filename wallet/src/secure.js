// Encrypted wallet record: one password protects every secret (owner ML-DSA seed, gas account key).
// scrypt (N=2^17, r=8, p=1) -> AES-256-GCM. Identity fields are authenticated as associated data,
// so a tampered record (e.g. a swapped public key or gas address) fails to decrypt.
//
// The same JSON is the backup file.
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { gcm } from '@noble/ciphers/aes.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { bytesToHex, hexToBytes } from 'viem';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { keypairFromSeed } from '../../signer/lib/digest.mjs';

export const MIN_PASSWORD = 10;
export const SCRYPT_N = 2 ** 17;
export const APP = 'pqvault-wallet';

export class WrongPassword extends Error {
  constructor() {
    super('Wrong password, or the wallet file is damaged.');
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function aad(r) {
  return enc.encode(
    JSON.stringify({ version: r.version, app: r.app, kdf: r.kdf, cipher: r.cipher, ownerPublicKey: r.ownerPublicKey, gasAddress: r.gasAddress }),
  );
}

async function deriveKey(password, kdf) {
  return scryptAsync(enc.encode(password.normalize('NFKC')), hexToBytes(kdf.salt), { N: kdf.N, r: kdf.r, p: kdf.p, dkLen: 32, maxmem: 2 ** 30 });
}

export function ownerPublicKeyOf(seedHex) {
  return bytesToHex(keypairFromSeed(hexToBytes(seedHex)).publicKey);
}

/** Fresh secrets: new ML-DSA-65 seed and new gas account key. */
export function newSecrets() {
  return { ownerSeed: bytesToHex(randomBytes(32)), gasKey: generatePrivateKey() };
}

/** Encrypts secrets into `record` (fields outside the ciphertext stay as they are). */
export function seal(record, secrets, key) {
  record.ownerPublicKey = ownerPublicKeyOf(secrets.ownerSeed);
  record.gasAddress = privateKeyToAccount(secrets.gasKey).address;
  record.cipher = { name: 'aes-256-gcm', iv: bytesToHex(randomBytes(12)) };
  record.ciphertext = bytesToHex(gcm(key, hexToBytes(record.cipher.iv), aad(record)).encrypt(enc.encode(JSON.stringify(secrets))));
  return record;
}

/** Creates a new encrypted record. Returns { record, key } (key stays in memory while unlocked). */
export async function createRecord(password, secrets, extra = {}) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`);
  const record = {
    version: 1,
    app: APP,
    kdf: { name: 'scrypt', N: SCRYPT_N, r: 8, p: 1, salt: bytesToHex(randomBytes(32)) },
    ...extra,
  };
  const key = await deriveKey(password, record.kdf);
  return { record: seal(record, secrets, key), key };
}

/** Decrypts a record. Returns { secrets, key }. */
export async function openRecord(record, password) {
  if (record?.app !== APP || record.version !== 1) throw new Error('This is not a wallet backup file.');
  const key = await deriveKey(password, record.kdf);
  let secrets;
  try {
    secrets = JSON.parse(dec.decode(gcm(key, hexToBytes(record.cipher.iv), aad(record)).decrypt(hexToBytes(record.ciphertext))));
  } catch {
    key.fill(0);
    throw new WrongPassword();
  }
  if (ownerPublicKeyOf(secrets.ownerSeed) !== record.ownerPublicKey || privateKeyToAccount(secrets.gasKey).address !== record.gasAddress) {
    key.fill(0);
    throw new WrongPassword();
  }
  return { secrets, key };
}
