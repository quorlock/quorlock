// Encrypted keystore for the ML-DSA-65 owner seed: scrypt + AES-256-GCM.
// Pure JS (noble), so the same code runs in Node and in the browser wallet.
//
// File format (JSON):
// {
//   "version": 1, "kind": "ml-dsa-65-seed",
//   "publicKey": "0x…1952 bytes",          // not secret, kept for convenience
//   "kdf": { "name": "scrypt", "N": 131072, "r": 8, "p": 1, "salt": "0x…32" },
//   "cipher": { "name": "aes-256-gcm", "iv": "0x…12" },
//   "ciphertext": "0x…48"                   // 32-byte seed + 16-byte tag
// }
// The header (version, kind, publicKey, kdf, cipher) is authenticated as AES-GCM associated data,
// so swapping the stored public key or KDF parameters makes decryption fail.
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { gcm } from '@noble/ciphers/aes.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { bytesToHex, hexToBytes, keccak256 } from 'viem';
import { keypairFromSeed } from './digest.mjs';

export const MIN_PASSWORD_LENGTH = 10;
export const DEFAULT_SCRYPT_N = 2 ** 17;

export class WrongPasswordError extends Error {
  constructor() {
    super('wrong password or corrupted keystore');
    this.name = 'WrongPasswordError';
  }
}

export function generateSeed() {
  return randomBytes(32);
}

function header(ks) {
  return new TextEncoder().encode(
    JSON.stringify({ version: ks.version, kind: ks.kind, publicKey: ks.publicKey, kdf: ks.kdf, cipher: ks.cipher }),
  );
}

async function deriveKey(password, kdf) {
  return scryptAsync(new TextEncoder().encode(password.normalize('NFKC')), hexToBytes(kdf.salt), {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    dkLen: 32,
    maxmem: 2 ** 30,
  });
}

/** Encrypts a 32-byte seed. `N` may be lowered for tests only. */
export async function encryptSeed(seed, password, { N = DEFAULT_SCRYPT_N } = {}) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const ks = {
    version: 1,
    kind: 'ml-dsa-65-seed',
    publicKey: bytesToHex(keypairFromSeed(seed).publicKey),
    kdf: { name: 'scrypt', N, r: 8, p: 1, salt: bytesToHex(randomBytes(32)) },
    cipher: { name: 'aes-256-gcm', iv: bytesToHex(randomBytes(12)) },
  };
  const key = await deriveKey(password, ks.kdf);
  ks.ciphertext = bytesToHex(gcm(key, hexToBytes(ks.cipher.iv), header(ks)).encrypt(seed));
  key.fill(0);
  return ks;
}

/** Returns the 32-byte seed, or throws WrongPasswordError. */
export async function decryptSeed(ks, password) {
  if (ks?.version !== 1 || ks.kind !== 'ml-dsa-65-seed') throw new Error('unsupported keystore');
  if (ks.kdf?.name !== 'scrypt' || ks.cipher?.name !== 'aes-256-gcm') throw new Error('unsupported keystore');
  const key = await deriveKey(password, ks.kdf);
  let seed;
  try {
    seed = gcm(key, hexToBytes(ks.cipher.iv), header(ks)).decrypt(hexToBytes(ks.ciphertext));
  } catch {
    throw new WrongPasswordError();
  } finally {
    key.fill(0);
  }
  if (bytesToHex(keypairFromSeed(seed).publicKey) !== ks.publicKey) throw new WrongPasswordError();
  return seed;
}

export function keyId(ks) {
  return keccak256(ks.publicKey);
}
