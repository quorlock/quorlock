// Drives the built wallet (dist/index.html) in headless Chrome against a local anvil chain.
// Needs: `npm run build`, `forge build` in ../contracts, anvil, and Chrome/Edge installed
// (or CHROME_PATH pointing at a Chromium-based browser).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createPublicClient, createWalletClient, getAddress, http, keccak256, parseAbi, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, '..', 'dist', 'index.html');
const OUT = join(here, '..', '..', 'contracts', 'out');
const SHOTS = process.env.SHOTS_DIR; // optional: save screenshots here

const KEYS = {
  funder: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  agent: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
};
const PASSWORD = 'correct horse battery';
const alice = getAddress('0x00000000000000000000000000000000000a11ce');
const merchant = getAddress('0x000000000000000000000000000000000000b0b0');
const vaultAbi = parseAbi([
  'function ownerKeyId() view returns (bytes32)',
  'function agentPay(address to, uint256 amount)',
]);

const chromePath = () =>
  [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => p && existsSync(p));

let anvil, rpcUrl, server, url, browser, page, publicClient, funder, chain, tmp;
let factory, usdg;

async function deploy(file, name, args = []) {
  const a = JSON.parse(await readFile(join(OUT, file, `${name}.json`), 'utf8'));
  const hash = await funder.deployContract({ abi: a.abi, bytecode: a.bytecode.object, args });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  return { address: r.contractAddress, abi: a.abi };
}

const text = (sel) => page.locator(sel).innerText();
async function waitStatus(sel, re, timeout = 120_000) {
  await page.locator(sel).filter({ hasText: re }).waitFor({ timeout });
}
async function shot(name) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
}

before(async () => {
  if (!existsSync(DIST)) throw new Error('run `npm run build` first');
  if (!existsSync(join(OUT, 'PQVaultFactory.sol'))) throw new Error('run `forge build` in contracts/ first');
  const exe = chromePath();
  if (!exe) throw new Error('no Chrome/Edge found; set CHROME_PATH');

  const port = 19545 + Math.floor(Math.random() * 1000);
  rpcUrl = `http://127.0.0.1:${port}`;
  const bin = join(homedir(), '.foundry', 'bin', process.platform === 'win32' ? 'anvil.exe' : 'anvil');
  anvil = spawn(existsSync(bin) ? bin : 'anvil', ['--port', String(port), '--gas-limit', '300000000', '--silent'], { stdio: 'ignore' });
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
  funder = createWalletClient({ chain, transport: http(rpcUrl), account: privateKeyToAccount(KEYS.funder) });
  const verifier = await deploy('MLDSA65Verifier.sol', 'MLDSA65Verifier');
  factory = await deploy('PQVaultFactory.sol', 'PQVaultFactory', [verifier.address]);
  usdg = await deploy('MockERC20.sol', 'MockERC20');

  const html = await readFile(DIST);
  server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/`;

  tmp = await mkdtemp(join(tmpdir(), 'pqwallet-'));
  browser = await chromium.launch({ executablePath: exe, headless: true });
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => console.error('page error:', e));
});

after(async () => {
  await browser?.close();
  server?.close();
  anvil?.kill();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe('wallet UI', () => {
  let backupPath, gasAddress, vault, firstKeyId;

  it('onboarding: create a wallet on a custom RPC and download the backup', async () => {
    await page.goto(url);
    await page.getByText('Create a wallet').first().waitFor();
    await shot('01-onboarding');
    await page.fill('#pw', PASSWORD);
    await page.fill('#pw2', PASSWORD);
    await page.check('input[name=net][value=custom]');
    await page.fill('#rpc', rpcUrl);
    await page.fill('#factory', factory.address);
    // both acknowledgements are required
    await page.click('#create-btn');
    await waitStatus('#create-status', /confirm both/);
    await page.check('#ack1');
    await page.check('#ack2');
    await page.click('#create-btn');
    await page.locator('#backup-notice').waitFor({ timeout: 60_000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#backup-now')]);
    backupPath = join(tmp, 'backup-1.json');
    await dl.saveAs(backupPath);
    const backup = JSON.parse(await readFile(backupPath, 'utf8'));
    assert.equal(backup.app, 'pqvault-wallet');
    assert.ok(!JSON.stringify(backup).includes('ownerSeed'), 'backup must not contain plaintext secrets');
    gasAddress = backup.gasAddress;
  });

  it('gas account shows its balance after funding; settings save the USDG token', async () => {
    await funder.sendTransaction({ to: gasAddress, value: parseEther('5') });
    await page.fill('#set-usdg', usdg.address);
    await page.click('#save-settings');
    await waitStatus('#settings-status', /Saved/);
    await page.locator('#gas-balance').filter({ hasText: '5 ETH' }).waitFor();
  });

  it('creates and registers a vault, then moves ETH into it', async () => {
    await page.check('#cv-register');
    await page.click('#cv-btn');
    await waitStatus('#cv-status, #vault-body', /Vault created|Address/);
    await page.locator('#vault-address').waitFor({ timeout: 120_000 });
    vault = getAddress((await text('#vault-address')).split(/\s/)[0]);
    assert.match(await text('#key-registered'), /registered/);
    firstKeyId = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'ownerKeyId' });
    await page.fill('#fund-amount', '0.5');
    await page.click('#fund-btn');
    await waitStatus('#vault-status', /Moved 0.5 ETH/);
    assert.equal(await text('#vault-eth'), '0.5');
    await funder.writeContract({ address: usdg.address, abi: usdg.abi, functionName: 'mint', args: [vault, 100_000_000n] });
  });

  it('send ETH: review shows the digest and fee, then sign and send', async () => {
    await page.fill('#send-to', alice);
    await page.fill('#send-amount', '0.1');
    await page.click('#send-review');
    await page.locator('#send-preview-box').waitFor({ timeout: 60_000 });
    const preview = await text('#send-preview-box');
    assert.match(preview, /0x[0-9a-f]{64}/);
    assert.match(preview, /3,309 bytes/);
    await shot('02-send-preview');
    await page.click('#send-confirm');
    await waitStatus('#send-status', /Sent 0.1 ETH/);
    assert.equal(await publicClient.getBalance({ address: alice }), parseEther('0.1'));
  });

  it('send USDG with the token decimals', async () => {
    await page.click('#refresh');
    await page.fill('#send-to', alice);
    await page.fill('#send-amount', '2.5');
    await page.selectOption('#send-asset', 'usdg');
    await page.click('#send-review');
    await page.locator('#send-preview-box').waitFor({ timeout: 60_000 });
    await page.click('#send-confirm');
    await waitStatus('#send-status', /Sent 2.5 USDG/);
    const bal = await publicClient.readContract({ address: usdg.address, abi: usdg.abi, functionName: 'balanceOf', args: [alice] });
    assert.equal(bal, 2_500_000n);
  });

  it('agent allowance: set, agent pays, shows remaining, revoke', async () => {
    const agent = privateKeyToAccount(KEYS.agent);
    await page.fill('#al-agent', agent.address);
    await page.fill('#al-daily', '0.01');
    await page.fill('#al-days', '7');
    await page.click('#al-set');
    await waitStatus('#allow-status', /Allowance set/);
    assert.equal(getAddress(await text('#allowance-state')), agent.address);
    const agentWallet = createWalletClient({ chain, transport: http(rpcUrl), account: agent });
    const h = await agentWallet.writeContract({ address: vault, abi: vaultAbi, functionName: 'agentPay', args: [merchant, parseEther('0.004')] });
    await publicClient.waitForTransactionReceipt({ hash: h });
    await page.click('#refresh');
    await page.locator('#allowance-now').filter({ hasText: '0.006' }).waitFor();
    await shot('03-allowance');
  });

  it('activity lists sends, token sends, allowance, agent payment and deposits', async () => {
    await page.locator('#activity li').filter({ hasText: 'Agent paid 0.004 ETH' }).waitFor();
    const list = await text('#activity');
    for (const s of ['Sent 0.1 ETH', 'Sent 2.5 USDG', 'Set agent allowance', 'Agent paid 0.004 ETH', 'Received 0.5 ETH']) {
      assert.ok(list.includes(s), `activity should include "${s}"`);
    }
    await page.click('#al-revoke');
    await waitStatus('#allow-status', /Allowance revoked/);
    await page.locator('#allowance-state').filter({ hasText: 'No allowance' }).waitFor();
  });

  it('rotate owner key: same vault, new key on-chain, wallet keeps working', async () => {
    await page.click('#rotate');
    await waitStatus('#rotate-status', /Owner key rotated/);
    const newId = await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: 'ownerKeyId' });
    assert.notEqual(newId, firstKeyId);
    // send with the new (unregistered) key
    await page.fill('#send-to', alice);
    await page.fill('#send-amount', '0.01');
    await page.selectOption('#send-asset', 'eth');
    await page.click('#send-review');
    await page.locator('#send-preview-box').waitFor({ timeout: 60_000 });
    await page.click('#send-confirm');
    await waitStatus('#send-status', /Sent 0.01 ETH/);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
    backupPath = join(tmp, 'backup-2.json');
    await dl.saveAs(backupPath);
    const b = JSON.parse(await readFile(backupPath, 'utf8'));
    assert.equal(keccak256(b.ownerPublicKey), newId);
    await shot('04-main');
  });

  it('lock, wrong password, unlock', async () => {
    await page.click('#lock');
    await page.fill('#upw', 'not my password');
    await page.click('#unlock-btn');
    await waitStatus('#unlock-status', /Wrong password/, 60_000);
    await page.fill('#upw', PASSWORD);
    await page.click('#unlock-btn');
    await page.locator('#vault-address').waitFor({ timeout: 60_000 });
  });

  it('remove from device, then restore from the backup', async () => {
    await page.click('#remove');
    await page.getByText('Create a wallet').first().waitFor();
    await page.reload();
    await page.getByText('Create a wallet').first().waitFor(); // nothing left in IndexedDB
    await page.click('[data-tab=restore]');
    await page.setInputFiles('#file', backupPath);
    await page.fill('#rpw', PASSWORD);
    await page.click('#restore-btn');
    await page.locator('#vault-address').waitFor({ timeout: 60_000 });
    assert.equal(getAddress((await text('#vault-address')).split(/\s/)[0]), vault);
  });
});
