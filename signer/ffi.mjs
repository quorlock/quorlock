#!/usr/bin/env node
// Helper called by Foundry tests through vm.ffi. Every command prints one 0x-prefixed hex string.
//
//   keygen   <seed32>               -> ML-DSA-65 public key (1952 bytes)
//   sign     <seed32> <msg>         -> ML-DSA-65 signature (3309 bytes), deterministic, empty context
//   verify   <pk> <msg> <sig>       -> 0x01 / 0x00
//   shake128 <data> <outLen>        -> SHAKE128 output
//   shake256 <data> <outLen>        -> SHAKE256 output
//
// Seeds are test-only. Never pass a real key through this script.
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { shake128, shake256 } from '@noble/hashes/sha3.js';

const fromHex = (h) => {
  const s = h.startsWith('0x') ? h.slice(2) : h;
  return Uint8Array.from(Buffer.from(s, 'hex'));
};
const out = (bytes) => process.stdout.write('0x' + Buffer.from(bytes).toString('hex'));

const [cmd, ...args] = process.argv.slice(2);

switch (cmd) {
  case 'keygen': {
    const { publicKey } = ml_dsa65.keygen(fromHex(args[0]));
    out(publicKey);
    break;
  }
  case 'sign': {
    const { secretKey } = ml_dsa65.keygen(fromHex(args[0]));
    out(ml_dsa65.sign(fromHex(args[1]), secretKey, { extraEntropy: false }));
    break;
  }
  case 'verify': {
    const ok = ml_dsa65.verify(fromHex(args[2]), fromHex(args[1]), fromHex(args[0]));
    out([ok ? 1 : 0]);
    break;
  }
  case 'shake128':
    out(shake128(fromHex(args[0]), { dkLen: Number(args[1]) }));
    break;
  case 'shake256':
    out(shake256(fromHex(args[0]), { dkLen: Number(args[1]) }));
    break;
  default:
    process.stderr.write(`unknown command: ${cmd}\n`);
    process.exit(1);
}
