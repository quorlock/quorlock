// End-to-end tests: local anvil + Phase 1 contracts + the pqvault CLI + the x402 SDK.
// Needs `forge build` in ../contracts and anvil on PATH (or in ~/.foundry/bin).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import {
  createPublicClient,
  createWalletClient,
  getAddress,
  http,
  keccak256,
  parseEther,
  toHex,
  zeroAddress,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { executeDigest } from '../lib/digest.mjs';
import { decryptSeed, encryptSeed, generateSeed, WrongPasswordError } from '../lib/keystore.mjs';
import { vaultAbi, factoryAbi } from '../lib/abi.mjs';
import { createPayingFetch, requirePayment, X402Error, decodeHeader, encodeHeader, proofMessage } from '../../sdk/index.mjs';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..');
const OUT = join(ROOT, 'contracts', 'out');
const CLI = join(here, '..', 'sign.mjs');

// anvil's well-known test keys (never use on a real network)
const KEYS = {
  gas: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  agent: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  merchant: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a8da2a6c4ccd',
  relayer: '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
};
const acct = Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, privateKeyToAccount(v)]));
const PASSWORD = 'correct horse battery';

let anvil, rpcUrl, publicClient, gasWallet, chain, tmp;
let factory, verifier, token;

const artifact = async (file, name) => JSON.parse(await readFile(join(OUT, file, `${name}.json`), 'utf8'));

async function deploy(file, name, args = []) {
  const a = await artifact(file, name);
  const hash = await gasWallet.deployContract({ abi: a.abi, bytecode: a.bytecode.object, args });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  return { address: r.contractAddress, abi: a.abi };
}

function anvilBin() {
  const local = join(homedir(), '.foundry', 'bin', process.platform === 'win32' ? 'anvil.exe' : 'anvil');
  return existsSync(local) ? local : 'anvil';
}

async function cli(args, env = {}) {
  const { stdout } = await run(process.execPath, [CLI, ...args], {
    env: { ...process.env, RPC_URL: rpcUrl, GAS_PRIVATE_KEY: KEYS.gas, PQ_PASSWORD: PASSWORD, PQ_SCRYPT_N: '1024', ...env },
    maxBuffer: 1 << 24,
  });
  return stdout.trim();
}

async function cliFails(args, env) {
  try {
    await cli(args, env);
  } catch (e) {
    return e.stderr;
  }
  assert.fail(`expected "${args[0]}" to fail`);
}

before(async () => {
  if (!existsSync(join(OUT, 'PQVaultFactory.sol'))) throw new Error('run `forge build` in contracts/ first');
  const port = 18545 + Math.floor(Math.random() * 1000);
  rpcUrl = `http://127.0.0.1:${port}`;
  anvil = spawn(anvilBin(), ['--port', String(port), '--gas-limit', '300000000', '--silent'], { stdio: 'ignore' });
  publicClient = createPublicClient({ transport: http(rpcUrl) });
  for (let i = 0; ; i++) {
    try {
      await publicClient.getChainId();
      break;
    } catch {
      if (i > 100) throw new Error('anvil did not start');
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  chain = { id: 31337, name: 'anvil', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
  publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  gasWallet = createWalletClient({ chain, transport: http(rpcUrl), account: acct.gas });
  verifier = await deploy('MLDSA65Verifier.sol', 'MLDSA65Verifier');
  factory = await deploy('PQVaultFactory.sol', 'PQVaultFactory', [verifier.address]);
  token = await deploy('MockERC20.sol', 'MockERC20');
  tmp = await mkdtemp(join(tmpdir(), 'pqvault-'));
});

after(async () => {
  anvil?.kill();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

// ------------------------------------------------------------------ library

describe('digest & keystore', () => {
  it('executeDigest matches PQVault.hashExecute', async () => {
    const pk = (await encryptSeed(generateSeed(), PASSWORD, { N: 1024 })).publicKey;
    const salt = keccak256(toHex('digest-test'));
    await gasWallet.writeContract({ address: factory.address, abi: factoryAbi, functionName: 'createVault', args: [pk, salt, zeroAddress] });
    const vault = await publicClient.readContract({ address: factory.address, abi: factoryAbi, functionName: 'predictVault', args: [pk, salt, zeroAddress] });
    for (let i = 0; i < 5; i++) {
      const a = {
        chainId: 31337,
        vault,
        nonce: BigInt(i * 7),
        target: getAddress(toHex(i + 1, { size: 20 })),
        value: BigInt(i) * 10n ** 17n,
        data: i % 2 ? '0x' : toHex(`call ${i}`),
        gasLimit: 100_000n + BigInt(i),
        deadline: 1_900_000_000n + BigInt(i),
      };
      const onchain = await publicClient.readContract({
        address: vault,
        abi: vaultAbi,
        functionName: 'hashExecute',
        args: [a.nonce, a.target, a.value, a.data, a.gasLimit, a.deadline],
      });
      assert.equal(executeDigest(a), onchain);
    }
  });

  it('keystore round-trips and rejects a wrong password or tampered header', async () => {
    const seed = generateSeed();
    const ks = await encryptSeed(seed, PASSWORD, { N: 1024 });
    assert.deepEqual(await decryptSeed(ks, PASSWORD), seed);
    await assert.rejects(decryptSeed(ks, 'not the password'), WrongPasswordError);
    const other = await encryptSeed(generateSeed(), PASSWORD, { N: 1024 });
    await assert.rejects(decryptSeed({ ...ks, publicKey: other.publicKey }, PASSWORD), WrongPasswordError);
    await assert.rejects(encryptSeed(seed, 'short'), /at least 10/);
  });
});

// ------------------------------------------------------------------ CLI + x402

describe('pqvault CLI and x402 payments', () => {
  let keyFile, vault;
  const alice = getAddress('0x00000000000000000000000000000000000a11ce');

  it('keygen writes an encrypted key and refuses to overwrite it', async () => {
    keyFile = join(tmp, 'owner.key');
    await cli(['keygen', '--out', keyFile, '--pk-out', join(tmp, 'owner.pk')]);
    const ks = JSON.parse(await readFile(keyFile, 'utf8'));
    assert.equal(ks.kind, 'ml-dsa-65-seed');
    assert.equal((await readFile(join(tmp, 'owner.pk'), 'utf8')).length, 2 + 1952 * 2);
    assert.match(await cliFails(['keygen', '--out', keyFile]), /already exists/);
  });

  it('create-vault + fund', async () => {
    vault = getAddress(await cli(['create-vault', '--key', keyFile, '--factory', factory.address]));
    assert.equal(await cli(['create-vault', '--key', keyFile, '--factory', factory.address]), vault); // idempotent
    await cli(['fund', '--vault', vault, '--value', '1']);
    assert.equal(await publicClient.getBalance({ address: vault }), parseEther('1'));
  });

  it('send ETH with an unregistered key, then register and send again', async () => {
    await cli(['send', '--key', keyFile, '--vault', vault, '--to', alice, '--value', '0.1']);
    assert.equal(await publicClient.getBalance({ address: alice }), parseEther('0.1'));
    assert.match(await cli(['register', '--vault', vault]), /registered/);
    await cli(['send', '--key', keyFile, '--vault', vault, '--to', alice, '--value', '0.1']);
    assert.equal(await publicClient.getBalance({ address: alice }), parseEther('0.2'));
    const info = JSON.parse(await cli(['info', '--vault', vault, '--json']));
    assert.equal(info.nonce, '2');
    assert.equal(info.registered, true);
  });

  it('send-token transfers an ERC-20 using its decimals', async () => {
    await gasWallet.writeContract({ address: token.address, abi: token.abi, functionName: 'mint', args: [vault, 100_000_000n] });
    await cli(['send-token', '--key', keyFile, '--vault', vault, '--token', token.address, '--to', alice, '--amount', '2.5']);
    const bal = await publicClient.readContract({ address: token.address, abi: token.abi, functionName: 'balanceOf', args: [alice] });
    assert.equal(bal, 2_500_000n);
  });

  it('relay-only payload can be submitted by another gas account', async () => {
    const payload = join(tmp, 'action.json');
    await cli(['send', '--key', keyFile, '--vault', vault, '--to', alice, '--value', '0.05', '--relay-only', '--out', payload]);
    const before = await publicClient.getBalance({ address: alice });
    await cli(['relay', '--payload', payload], { GAS_PRIVATE_KEY: KEYS.relayer });
    assert.equal(await publicClient.getBalance({ address: alice }), before + parseEther('0.05'));
    // the same payload cannot be replayed
    assert.match(await cliFails(['relay', '--payload', payload], { GAS_PRIVATE_KEY: KEYS.relayer }), /BadSignature/);
  });

  it('wrong password is refused before anything is sent', async () => {
    assert.match(
      await cliFails(['send', '--key', keyFile, '--vault', vault, '--to', alice, '--value', '0.01'], { PQ_PASSWORD: 'wrong password!' }),
      /wrong password/,
    );
  });

  describe('x402', () => {
    let server, baseUrl, implementation;
    const price = parseEther('0.001');
    const agentWallet = () => createWalletClient({ chain, transport: http(rpcUrl), account: acct.agent });

    before(async () => {
      await cli(['allowance-set', '--key', keyFile, '--vault', vault, '--agent', acct.agent.address, '--asset', 'eth', '--daily', '0.003', '--days', '1']);
      implementation = await publicClient.readContract({ address: factory.address, abi: factoryAbi, functionName: 'implementation' });
      const app = express();
      const pay = (amount) =>
        requirePayment({ publicClient, payTo: acct.merchant.address, amount, implementation, maxTimeoutSeconds: 120 });
      app.get('/quote', pay(price), (req, res) => res.json({ ok: true, paidBy: req.x402.vault }));
      app.get('/pricey', pay(parseEther('0.0025')), (_req, res) => res.json({ ok: true }));
      await new Promise((r) => (server = app.listen(0, '127.0.0.1', r)));
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });
    after(() => server?.close());

    const payingFetch = (extra = {}) =>
      createPayingFetch({
        publicClient,
        walletClient: agentWallet(),
        vault,
        allowList: [acct.merchant.address],
        maxPerPayment: parseEther('0.003'),
        ...extra,
      });

    it('unpaid request gets 402 with a pqvault-allowance offer', async () => {
      const res = await fetch(`${baseUrl}/quote`);
      assert.equal(res.status, 402);
      const body = await res.json();
      assert.equal(body.accepts[0].scheme, 'pqvault-allowance');
      assert.equal(body.accepts[0].maxAmountRequired, price.toString());
      assert.equal(body.accepts[0].network, 'eip155:31337');
    });

    it('payingFetch pays from the allowance and gets the resource', async () => {
      const before = await publicClient.getBalance({ address: acct.merchant.address });
      const payments = [];
      const res = await payingFetch({ onPayment: (p) => payments.push(p) })(`${baseUrl}/quote`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ok: true, paidBy: vault });
      assert.equal(await publicClient.getBalance({ address: acct.merchant.address }), before + price);
      assert.equal(payments.length, 1);
      assert.equal(payments[0].settlement.success, true);
    });

    it('a payment proof cannot be replayed', async () => {
      let header;
      const spy = async (input, init) => {
        const h = new Headers(init?.headers).get('X-PAYMENT');
        if (h) header = h;
        return fetch(input, init);
      };
      assert.equal((await payingFetch({ fetch: spy })(`${baseUrl}/quote`)).status, 200);
      const replay = await fetch(`${baseUrl}/quote`, { headers: { 'X-PAYMENT': header } });
      assert.equal(replay.status, 402);
      assert.match((await replay.json()).error, /used|expired/);
    });

    it('someone who sees the tx hash cannot claim it with their own signature', async () => {
      let header;
      const capture = async (input, init) => {
        const h = new Headers(init?.headers).get('X-PAYMENT');
        if (h) {
          header = h;
          return new Response('swallowed', { status: 500 }); // the agent's request never reaches the server
        }
        return fetch(input, init);
      };
      await payingFetch({ fetch: capture })(`${baseUrl}/quote`);
      const stolen = decodeHeader(header);
      // attacker asks for a fresh challenge and signs the proof with their own key
      const offer = (await (await fetch(`${baseUrl}/quote`)).json()).accepts[0];
      const message = proofMessage({ network: offer.network, resource: offer.resource, challenge: offer.extra.challenge, txHash: stolen.payload.txHash });
      const signature = await createWalletClient({ chain, transport: http(rpcUrl), account: acct.relayer }).signMessage({ message });
      const forged = encodeHeader({ ...stolen, payload: { ...stolen.payload, challenge: offer.extra.challenge, signature } });
      const res = await fetch(`${baseUrl}/quote`, { headers: { 'X-PAYMENT': forged } });
      assert.equal(res.status, 402);
      assert.match((await res.json()).error, /not signed by the paying agent/);
    });

    it('client limits: payee allow-list, per-payment cap, daily allowance', async () => {
      await assert.rejects(
        payingFetch({ allowList: [alice] })(`${baseUrl}/quote`),
        (e) => e instanceof X402Error && e.code === 'PAYEE_NOT_ALLOWED',
      );
      await assert.rejects(
        payingFetch({ maxPerPayment: parseEther('0.0005') })(`${baseUrl}/quote`),
        (e) => e instanceof X402Error && e.code === 'OVER_CAP',
      );
      // 0.003 daily: 0.001 x3 already spent above
      await assert.rejects(payingFetch()(`${baseUrl}/pricey`), (e) => e instanceof X402Error && e.code === 'ALLOWANCE_EXHAUSTED');
    });

    it('allowance-revoke stops the agent', async () => {
      await cli(['allowance-revoke', '--key', keyFile, '--vault', vault]);
      await assert.rejects(payingFetch()(`${baseUrl}/quote`), (e) => e instanceof X402Error && e.code === 'NOT_AGENT');
    });
  });

  it('rotate: same address, old key refused, new key works', async () => {
    const newKey = join(tmp, 'new.key');
    await cli(['keygen', '--out', newKey]);
    await cli(['rotate', '--key', keyFile, '--new-key', newKey, '--vault', vault, '--register']);
    assert.match(
      await cliFails(['send', '--key', keyFile, '--vault', vault, '--to', alice, '--value', '0.01']),
      /not the owner key/,
    );
    const before = await publicClient.getBalance({ address: alice });
    await cli(['send', '--key', newKey, '--vault', vault, '--to', alice, '--value', '0.01']);
    assert.equal(await publicClient.getBalance({ address: alice }), before + parseEther('0.01'));
  });

  it('the digest binds the chain id', () => {
    const a = { chainId: 31337, vault, nonce: 0n, target: alice, value: 1n, data: '0x', gasLimit: 1n, deadline: 1n };
    assert.notEqual(executeDigest(a), executeDigest({ ...a, chainId: 4663 }));
  });
});
