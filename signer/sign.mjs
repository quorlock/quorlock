#!/usr/bin/env node
// pqvault: Quorlock command-line signer for PQVault contracts (ML-DSA-65 owner key).
// Run `node sign.mjs help` for usage.
import { parseArgs } from 'node:util';
import { readFile, writeFile, access } from 'node:fs/promises';
import readline from 'node:readline';
import { erc20Abi, formatEther, formatUnits, getAddress, isAddress, parseEther, parseUnits, zeroAddress } from 'viem';
import { decryptSeed, encryptSeed, generateSeed, DEFAULT_SCRYPT_N, MIN_PASSWORD_LENGTH } from './lib/keystore.mjs';
import { publicKeyHex, signDigest } from './lib/digest.mjs';
import { FAUCET_URL, isMainnetBeta } from './lib/chains.mjs';
import {
  actionFromJson,
  actionToJson,
  assertOwner,
  connect,
  createVault,
  explainError,
  fundVault,
  prepareAction,
  registerOwnerKey,
  registerPublicKey,
  revokeAllowanceParams,
  rotateKeyParams,
  setAllowanceParams,
  signAction,
  submitAction,
  transferEthParams,
  transferTokenParams,
  vaultInfo,
} from './lib/vault.mjs';

const HELP = `pqvault: Quorlock post-quantum vault signer (ML-DSA-65)

Environment:
  RPC_URL          RPC endpoint (default: Robinhood Chain testnet)
  GAS_PRIVATE_KEY  ECDSA key of the gas account that submits transactions (testnet!)
  PQ_PASSWORD      keystore password (otherwise asked interactively)
  FACTORY          PQVaultFactory address (for create-vault)

Keys
  keygen        --out owner.key [--pk-out owner.pk]      new encrypted ML-DSA-65 key
  pubkey        --key owner.key                          print the public key (hex)

Vault
  create-vault  --key owner.key [--factory 0x..] [--salt 0x..] [--register]
  info          --vault 0x.. [--token 0x..]
  fund          --vault 0x.. --value 0.01                gas account -> vault (ETH)
  register      --vault 0x..                             store the expanded key (~25M gas, once)

Owner actions (signed with the ML-DSA key, submitted by the gas account)
  send          --key --vault --to 0x.. --value 0.001
  send-token    --key --vault --token 0x.. --to 0x.. --amount 1.5
  call          --key --vault --to 0x.. [--value 0] --data 0x.. [--gas-limit 300000]
  allowance-set --key --vault --agent 0x.. --asset eth|0xToken --daily 0.01 --days 30
  allowance-revoke --key --vault
  rotate        --key old.key --new-key new.key --vault [--register]

  Add --relay-only to any owner action to print a signed JSON payload instead of sending it.

Relaying & manual signing
  relay         --payload action.json                    submit someone's signed action
  sign-digest   --key owner.key --digest 0x.. [--out sig.txt]
`;

const { positionals, values: o } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    'pk-out': { type: 'string' },
    key: { type: 'string' },
    'new-key': { type: 'string' },
    vault: { type: 'string' },
    factory: { type: 'string' },
    to: { type: 'string' },
    token: { type: 'string', multiple: true },
    value: { type: 'string' },
    amount: { type: 'string' },
    data: { type: 'string' },
    'gas-limit': { type: 'string' },
    agent: { type: 'string' },
    asset: { type: 'string' },
    daily: { type: 'string' },
    days: { type: 'string' },
    salt: { type: 'string' },
    digest: { type: 'string' },
    payload: { type: 'string' },
    register: { type: 'boolean' },
    'relay-only': { type: 'boolean' },
    rpc: { type: 'string' },
    json: { type: 'boolean' },
  },
});

const RPC_URL = o.rpc ?? process.env.RPC_URL ?? 'https://rpc.testnet.chain.robinhood.com/rpc';
const log = (...a) => console.error(...a);
const need = (name) => {
  const v = o[name];
  if (v === undefined || v === '') throw new Error(`--${name} is required`);
  return v;
};
const addr = (name) => {
  const v = need(name);
  if (!isAddress(v)) throw new Error(`--${name} is not an address`);
  return getAddress(v);
};

// ------------------------------------------------------------------ password & keys

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => {
      if (!muted) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stderr.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function password(confirm = false) {
  if (process.env.PQ_PASSWORD) return process.env.PQ_PASSWORD;
  if (!process.stdin.isTTY) throw new Error('set PQ_PASSWORD or run in a terminal');
  const p = await askHidden('Keystore password: ');
  if (confirm) {
    if (p.length < MIN_PASSWORD_LENGTH) throw new Error(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    if ((await askHidden('Repeat password: ')) !== p) throw new Error('passwords do not match');
  }
  return p;
}

async function loadSeed(path) {
  const ks = JSON.parse(await readFile(path, 'utf8'));
  log(`Unlocking ${path} ...`);
  return decryptSeed(ks, await password());
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ chain helpers

async function clients(needWallet) {
  const pk = process.env.GAS_PRIVATE_KEY;
  if (needWallet && !pk) throw new Error('set GAS_PRIVATE_KEY (gas account that pays for transactions)');
  const c = await connect({ rpcUrl: RPC_URL, privateKey: needWallet ? pk : undefined });
  if (isMainnetBeta(c.chainId)) log('⚠ Robinhood Chain mainnet BETA: vaults are capped at 0.05 ETH. Beta software.');
  return c;
}

function explorerTx(chain, hash) {
  const url = chain.blockExplorers?.default?.url;
  return url ? `${url}/tx/${hash}` : hash;
}

/** Shared flow for every owner action: prepare -> sign -> send or print payload. */
async function ownerAction(params) {
  const relayOnly = o['relay-only'];
  const { publicClient, walletClient, chain } = await clients(!relayOnly);
  const seed = await loadSeed(need('key'));
  try {
    await assertOwner(publicClient, params.vault, seed);
    const action = await prepareAction(publicClient, params);
    log(`nonce ${action.nonce}, deadline ${new Date(Number(action.deadline) * 1000).toISOString()}`);
    log(`digest ${action.digest}`);
    const signed = signAction(action, seed);
    if (relayOnly) {
      const json = actionToJson(signed);
      if (o.out) {
        await writeFile(o.out, json);
        log(`signed payload written to ${o.out}`);
      } else console.log(json);
      return;
    }
    log('submitting ...');
    const receipt = await submitAction(walletClient, publicClient, signed);
    log(`done: gas used ${receipt.gasUsed}`);
    console.log(explorerTx(chain, receipt.transactionHash));
  } finally {
    seed.fill(0);
  }
}

// ------------------------------------------------------------------ commands

const commands = {
  async help() {
    console.log(HELP);
  },

  async keygen() {
    const out = need('out');
    if (await exists(out)) throw new Error(`${out} already exists; refusing to overwrite a key`);
    const pass = await password(true);
    const seed = generateSeed();
    const N = process.env.PQ_SCRYPT_N ? Number(process.env.PQ_SCRYPT_N) : DEFAULT_SCRYPT_N; // tests lower N
    const ks = await encryptSeed(seed, pass, { N });
    seed.fill(0);
    await writeFile(out, JSON.stringify(ks, null, 2), { mode: 0o600 });
    if (o['pk-out']) await writeFile(o['pk-out'], ks.publicKey);
    log(`Encrypted key written to ${out}. Back it up: there is no recovery without this file and the password.`);
    console.log(ks.publicKey.slice(0, 18) + '…' + ` (${(ks.publicKey.length - 2) / 2} bytes)`);
  },

  async pubkey() {
    const ks = JSON.parse(await readFile(need('key'), 'utf8'));
    console.log(ks.publicKey);
  },

  async 'create-vault'() {
    const factory = o.factory ?? process.env.FACTORY;
    if (!factory) throw new Error('set FACTORY or --factory');
    const ks = JSON.parse(await readFile(need('key'), 'utf8'));
    const { publicClient, walletClient } = await clients(true);
    const { vault, created } = await createVault(walletClient, publicClient, {
      factory: getAddress(factory),
      publicKey: ks.publicKey,
      salt: o.salt,
    });
    log(created ? 'vault created' : 'vault already exists');
    if (o.register) {
      log('registering the expanded owner key (~25M gas) ...');
      await registerOwnerKey(walletClient, publicClient, vault);
    }
    console.log(vault);
  },

  async info() {
    const { publicClient } = await clients(false);
    const i = await vaultInfo(publicClient, addr('vault'), (o.token ?? []).map(getAddress));
    if (o.json) return console.log(actionToJson(i));
    console.log(`vault        ${i.vault}`);
    console.log(`ETH          ${formatEther(i.eth)}`);
    for (const [t, b] of Object.entries(i.tokenBalances)) {
      const dec = await publicClient.readContract({ address: t, abi: erc20Abi, functionName: 'decimals' });
      console.log(`token        ${t}  ${formatUnits(b, dec)}`);
    }
    console.log(`nonce        ${i.nonce}`);
    console.log(`owner key    ${i.ownerKeyId} (${i.registered ? 'registered: cheap owner actions' : 'not registered'})`);
    console.log(`verifier     ${i.verifier}`);
    const a = i.allowance;
    if (a.agent === zeroAddress) console.log('allowance    none');
    else {
      console.log(`allowance    agent ${a.agent}, asset ${a.asset === zeroAddress ? 'ETH' : a.asset}`);
      console.log(`             daily ${a.dailyLimit}, remaining today ${i.remainingToday}, ends ${new Date(Number(a.expiry) * 1000).toISOString()}`);
    }
  },

  async fund() {
    const { publicClient, walletClient, chain } = await clients(true);
    const receipt = await fundVault(walletClient, publicClient, addr('vault'), parseEther(need('value')));
    console.log(explorerTx(chain, receipt.transactionHash));
  },

  async register() {
    const { publicClient, walletClient } = await clients(true);
    const r = await registerOwnerKey(walletClient, publicClient, addr('vault'));
    console.log(r.registered ? `registered (gas ${r.receipt.gasUsed})` : 'already registered');
  },

  async send() {
    await ownerAction(transferEthParams(addr('vault'), addr('to'), parseEther(need('value'))));
  },

  async 'send-token'() {
    const { publicClient } = await clients(false);
    const token = getAddress(need('token')[0]);
    const decimals = await publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'decimals' });
    await ownerAction(transferTokenParams(addr('vault'), token, addr('to'), parseUnits(need('amount'), decimals)));
  },

  async call() {
    await ownerAction({
      vault: addr('vault'),
      target: addr('to'),
      value: o.value ? parseEther(o.value) : 0n,
      data: need('data'),
      gasLimit: o['gas-limit'] ? BigInt(o['gas-limit']) : undefined,
    });
  },

  async 'allowance-set'() {
    const { publicClient, chainId } = await clients(false);
    const vault = addr('vault');
    const assetArg = need('asset');
    const asset = assetArg.toLowerCase() === 'eth' ? zeroAddress : getAddress(assetArg);
    const decimals =
      asset === zeroAddress ? 18 : await publicClient.readContract({ address: asset, abi: erc20Abi, functionName: 'decimals' });
    await ownerAction(
      setAllowanceParams(
        vault,
        { agent: addr('agent'), asset, dailyLimit: parseUnits(need('daily'), decimals), days: Number(need('days')) },
        chainId,
      ),
    );
  },

  async 'allowance-revoke'() {
    await ownerAction(revokeAllowanceParams(addr('vault')));
  },

  async rotate() {
    const vault = addr('vault');
    const next = JSON.parse(await readFile(need('new-key'), 'utf8'));
    if (o.register && !o['relay-only']) {
      const { publicClient, walletClient } = await clients(true);
      const verifier = (await vaultInfo(publicClient, vault)).verifier;
      log('registering the new key first (~25M gas) ...');
      await registerPublicKey(walletClient, publicClient, verifier, next.publicKey);
    }
    await ownerAction(rotateKeyParams(vault, next.publicKey));
    log('Owner key rotated. The old key no longer controls this vault.');
  },

  async relay() {
    const signed = actionFromJson(await readFile(need('payload'), 'utf8'));
    const { publicClient, walletClient, chain, chainId } = await clients(true);
    if (signed.chainId !== chainId) throw new Error(`payload is for chain ${signed.chainId}, RPC is chain ${chainId}`);
    const receipt = await submitAction(walletClient, publicClient, signed);
    console.log(explorerTx(chain, receipt.transactionHash));
  },

  async 'sign-digest'() {
    const seed = await loadSeed(need('key'));
    try {
      const sig = signDigest(seed, need('digest'));
      if (o.out) {
        await writeFile(o.out, sig);
        log(`signature written to ${o.out}`);
      } else console.log(sig);
    } finally {
      seed.fill(0);
    }
  },

  async faucet() {
    console.log(FAUCET_URL);
  },
};

const cmd = positionals[0] ?? 'help';
const fn = commands[cmd];
if (!fn) {
  console.error(`unknown command "${cmd}"\n`);
  console.error(HELP);
  process.exit(1);
}
try {
  await fn();
} catch (e) {
  console.error(`error: ${explainError(e)}`);
  process.exit(1);
}
