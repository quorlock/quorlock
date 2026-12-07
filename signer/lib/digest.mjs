// Owner-action digest, identical to PQVault.hashExecute, and ML-DSA-65 signing.
import { encodeAbiParameters, hexToBytes, keccak256, bytesToHex, toBytes } from 'viem';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const EXECUTE_TYPEHASH = keccak256(
  toBytes(
    'PQVault.Execute(uint256 chainId,address vault,uint256 nonce,address target,uint256 value,bytes32 dataHash,uint256 gasLimit,uint256 deadline)',
  ),
);

export const PUBLIC_KEY_BYTES = 1952;
export const SIGNATURE_BYTES = 3309;

const PARAMS = [
  { type: 'bytes32' },
  { type: 'uint256' },
  { type: 'address' },
  { type: 'uint256' },
  { type: 'address' },
  { type: 'uint256' },
  { type: 'bytes32' },
  { type: 'uint256' },
  { type: 'uint256' },
];

/**
 * @param {{chainId: number|bigint, vault: `0x${string}`, nonce: bigint, target: `0x${string}`,
 *          value: bigint, data: `0x${string}`, gasLimit: bigint, deadline: bigint}} a
 * @returns {`0x${string}`} the 32-byte digest the owner signs
 */
export function executeDigest(a) {
  return keccak256(
    encodeAbiParameters(PARAMS, [
      EXECUTE_TYPEHASH,
      BigInt(a.chainId),
      a.vault,
      BigInt(a.nonce),
      a.target,
      BigInt(a.value),
      keccak256(a.data ?? '0x'),
      BigInt(a.gasLimit),
      BigInt(a.deadline),
    ]),
  );
}

/** ML-DSA-65 key pair from a 32-byte seed. */
export function keypairFromSeed(seed) {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new Error('seed must be 32 bytes');
  return ml_dsa65.keygen(seed);
}

export function publicKeyHex(seed) {
  return bytesToHex(keypairFromSeed(seed).publicKey);
}

/**
 * Signs a 32-byte digest (pure ML-DSA-65, empty context). Uses hedged randomness by default,
 * as FIPS 204 recommends; signatures therefore differ between calls but all verify.
 */
export function signDigest(seed, digest) {
  const msg = hexToBytes(digest);
  if (msg.length !== 32) throw new Error('digest must be 32 bytes');
  const { secretKey } = keypairFromSeed(seed);
  try {
    return bytesToHex(ml_dsa65.sign(msg, secretKey));
  } finally {
    secretKey.fill(0);
  }
}

/** Local check before spending gas. */
export function verifyDigest(publicKey, digest, signature) {
  return ml_dsa65.verify(hexToBytes(signature), hexToBytes(digest), hexToBytes(publicKey));
}
