import { MARK } from './mark.js';
import './styles.css';
import {
  decodeFunctionData,
  erc20Abi,
  formatEther,
  formatUnits,
  getAddress,
  isAddress,
  keccak256,
  parseAbi,
  parseEther,
  parseUnits,
  zeroAddress,
} from 'viem';
import { hexToBytes } from 'viem';
import { vaultAbi } from '../../signer/lib/abi.mjs';
import { isMainnetBeta, MAINNET_BETA_CAP_WEI } from '../../signer/lib/chains.mjs';
import { SIGNATURE_BYTES } from '../../signer/lib/digest.mjs';
import {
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
} from '../../signer/lib/vault.mjs';
import { createRecord, MIN_PASSWORD, newSecrets, openRecord, ownerPublicKeyOf, seal, WrongPassword } from './secure.js';
import { deleteRecord, loadRecord, saveRecord } from './store.js';
import { clients, defaultNetwork, explorerAddr, explorerTx, isEth, PRESETS, probe } from './net.js';

const AUTO_LOCK_MS = 15 * 60 * 1000;
const eventsAbi = parseAbi([
  'event Executed(uint256 indexed nonce, address indexed target, uint256 value, bytes32 dataHash)',
  'event AgentPayment(address indexed agent, address indexed to, address indexed asset, uint256 amount)',
  'event Received(address indexed from, uint256 amount)',
]);

/** App state. Secrets exist only in memory while unlocked. */
const S = { record: null, secrets: null, key: null, c: null, info: null, usdgDecimals: 6, pending: null, lockTimer: null };

const app = document.getElementById('app');
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');
const fmt = (wei, dec = 18, max = 6) => {
  const s = formatUnits(wei, dec);
  const [i, f = ''] = s.split('.');
  const t = f.slice(0, max).replace(/0+$/, '');
  return t ? `${i}.${t}` : i;
};
const link = (href, text) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));

/** `target` is an element or a selector; selectors are resolved at write time because
 *  refresh() may have re-rendered the card that holds the status line. */
function setStatus(target, msg, kind = 'info') {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) return;
  el.className = `status ${kind}`;
  el.innerHTML = msg;
}

/** Runs an async action with a disabled button and a status line. */
async function run(btn, statusEl, busyText, fn) {
  const label = btn?.textContent;
  if (btn) {
    btn.disabled = true;
    btn.textContent = busyText;
  }
  setStatus(statusEl, `<span class="spinner"></span> ${esc(busyText)}`, 'info');
  try {
    const msg = await fn();
    setStatus(statusEl, msg ?? 'Done.', 'ok');
  } catch (e) {
    console.error(e);
    setStatus(statusEl, esc(e instanceof WrongPassword ? e.message : explainError(e)), 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = label;
    }
  }
}

// ------------------------------------------------------------------ layout

function shell(inner, { locked = true } = {}) {
  const net = S.record?.net;
  app.innerHTML = `
    <header class="top">
      <div class="brand"><span class="logo">${MARK}</span> Quorlock</div>
      <div class="top-right">
        ${net ? `<span class="pill ${net.kind === 'mainnet' ? 'warn' : ''}" id="net-pill">${esc(PRESETS[net.kind].label)}${net.kind === 'custom' ? ` · ${net.chainId}` : ''}</span>` : ''}
        ${!locked ? '<button class="ghost" id="lock">Lock</button>' : ''}
      </div>
    </header>
    <main>${inner}</main>`;
  $('#lock')?.addEventListener('click', lock);
}

// ------------------------------------------------------------------ onboarding

function viewOnboarding(tab = 'create') {
  shell(`
    <section class="hero">
      <h1>A vault only your post-quantum key can open.</h1>
      <p class="muted">Your owner key is ML-DSA-65 (FIPS 204). It never leaves this browser, and the vault contract checks every signature on-chain.</p>
    </section>
    <div class="tabs">
      <button class="tab ${tab === 'create' ? 'active' : ''}" data-tab="create">Create a wallet</button>
      <button class="tab ${tab === 'restore' ? 'active' : ''}" data-tab="restore">Restore from backup</button>
    </div>
    ${tab === 'create' ? createForm() : restoreForm()}`);
  app.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => viewOnboarding(b.dataset.tab)));
  if (tab === 'create') bindCreate();
  else bindRestore();
}

function createForm() {
  return `
  <form class="card narrow" id="create-form" autocomplete="off">
    <label>Password <span class="muted">(at least ${MIN_PASSWORD} characters)</span>
      <input type="password" id="pw" minlength="${MIN_PASSWORD}" required></label>
    <label>Repeat password <input type="password" id="pw2" required></label>
    <fieldset class="radios">
      <legend>Network</legend>
      <label class="radio"><input type="radio" name="net" value="testnet" checked> ${PRESETS.testnet.label} <span class="tag">free test ETH</span></label>
      <label class="radio"><input type="radio" name="net" value="mainnet"> ${PRESETS.mainnet.label}</label>
      <label class="radio"><input type="radio" name="net" value="custom"> Custom RPC (local node, other chain)</label>
    </fieldset>
    <details id="adv">
      <summary>Advanced</summary>
      <label>RPC URL <input id="rpc" placeholder="default for the network"></label>
      <label>Vault factory address <input id="factory" placeholder="0x… (optional, can be set later)"></label>
    </details>
    <label class="check"><input type="checkbox" id="ack1"> I understand this software is unaudited and I could lose the funds I put in.</label>
    <label class="check"><input type="checkbox" id="ack2"> I understand nobody can recover my wallet without my backup file and my password.</label>
    <button class="primary" id="create-btn" type="submit">Create wallet</button>
    <div class="status" id="create-status"></div>
  </form>`;
}

function bindCreate() {
  const form = $('#create-form');
  form.querySelectorAll('input[name=net]').forEach((r) =>
    r.addEventListener('change', () => {
      if (r.value === 'custom' && r.checked) $('#adv').open = true;
    }),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const st = $('#create-status');
    run($('#create-btn'), st, 'Creating keys and encrypting…', async () => {
      const pw = $('#pw').value;
      if (pw.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`);
      if (pw !== $('#pw2').value) throw new Error('Passwords do not match.');
      if (!$('#ack1').checked || !$('#ack2').checked) throw new Error('Please confirm both statements.');
      const kind = form.querySelector('input[name=net]:checked').value;
      const rpc = $('#rpc').value.trim();
      if (kind === 'custom' && !rpc) throw new Error('Enter the RPC URL for a custom network.');
      const net = defaultNetwork(kind, rpc);
      try {
        net.chainId = await probe(net.rpcUrl, kind === 'custom' ? null : net.chainId);
      } catch (err) {
        if (kind === 'custom') throw new Error(`Cannot reach the RPC: ${err.shortMessage ?? err.message}`);
        throw err;
      }
      const f = $('#factory').value.trim();
      if (f) {
        if (!isAddress(f)) throw new Error('Factory address is not valid.');
        net.factory = getAddress(f);
      }
      const secrets = newSecrets();
      const { record, key } = await createRecord(pw, secrets, { net, vault: null, createdAt: new Date().toISOString() });
      await saveRecord(record);
      Object.assign(S, { record, secrets, key });
      unlocked({ firstRun: true });
    });
  });
}

function restoreForm() {
  return `
  <form class="card narrow" id="restore-form" autocomplete="off">
    <label>Backup file <input type="file" id="file" accept="application/json,.json" required></label>
    <label>Password <input type="password" id="rpw" required></label>
    <button class="primary" id="restore-btn" type="submit">Restore</button>
    <div class="status" id="restore-status"></div>
  </form>`;
}

function bindRestore() {
  $('#restore-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#restore-btn'), '#restore-status', 'Decrypting…', async () => {
      const file = $('#file').files[0];
      if (!file) throw new Error('Choose your backup file.');
      let record;
      try {
        record = JSON.parse(await file.text());
      } catch {
        throw new Error('This file is not a wallet backup.');
      }
      const { secrets, key } = await openRecord(record, $('#rpw').value);
      await saveRecord(record);
      Object.assign(S, { record, secrets, key });
      unlocked();
    });
  });
}

// ------------------------------------------------------------------ lock / unlock

function viewLocked() {
  shell(`
    <form class="card narrow" id="unlock-form">
      <h2>Unlock</h2>
      <p class="muted">Gas account ${esc(short(S.record.gasAddress))}${S.record.vault ? ` · vault ${esc(short(S.record.vault.address))}` : ''}</p>
      <label>Password <input type="password" id="upw" autofocus required></label>
      <button class="primary" id="unlock-btn" type="submit">Unlock</button>
      <div class="status" id="unlock-status"></div>
      <button type="button" class="link danger" id="forget">Remove from this device</button>
    </form>`);
  $('#unlock-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#unlock-btn'), '#unlock-status', 'Unlocking…', async () => {
      const { secrets, key } = await openRecord(S.record, $('#upw').value);
      Object.assign(S, { secrets, key });
      unlocked();
    });
  });
  $('#forget').addEventListener('click', removeFromDevice);
}

function lock() {
  S.key?.fill(0);
  Object.assign(S, { secrets: null, key: null, c: null, info: null, pending: null });
  clearTimeout(S.lockTimer);
  viewLocked();
}

function bumpAutoLock() {
  clearTimeout(S.lockTimer);
  if (S.secrets) S.lockTimer = setTimeout(lock, AUTO_LOCK_MS);
}
['click', 'keydown'].forEach((ev) => document.addEventListener(ev, bumpAutoLock, { passive: true }));

async function persist() {
  seal(S.record, S.secrets, S.key);
  await saveRecord(S.record);
}

async function removeFromDevice() {
  if (!confirm('Remove this wallet from this browser? Without your backup file and password it cannot be recovered.')) return;
  await deleteRecord();
  S.key?.fill(0);
  Object.assign(S, { record: null, secrets: null, key: null, c: null, info: null });
  viewOnboarding();
}

function downloadBackup() {
  const blob = new Blob([JSON.stringify(S.record, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `quorlock-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  S.record.lastBackupAt = new Date().toISOString();
  saveRecord(S.record);
}

// ------------------------------------------------------------------ main view

function unlocked({ firstRun = false } = {}) {
  S.c = clients(S.record.net, S.secrets.gasKey);
  bumpAutoLock();
  viewMain(firstRun);
  reconcileRotation().finally(refresh);
}

function viewMain(firstRun) {
  const r = S.record;
  const net = r.net;
  shell(
    `
    ${firstRun ? `<div class="notice" id="backup-notice"><b>Download your backup now.</b> It is encrypted with your password. Without it, a lost browser profile means a lost wallet. <button class="primary small" id="backup-now">Download backup</button></div>` : ''}
    ${isMainnetBeta(net.chainId) ? '<div class="notice warn">Mainnet: keep at most 0.05 ETH in the vault.</div>' : ''}
    <div class="grid">
      <section class="card" id="vault-card"><h2>Vault</h2><div id="vault-body"><span class="spinner"></span></div></section>
      <section class="card" id="gas-card">
        <h2>Gas account</h2>
        <p class="muted">An ordinary account that only pays network fees. It cannot move vault funds. The chain accepts fees only from ECDSA accounts.</p>
        <div class="kv"><span>Address</span><span class="mono">${esc(r.gasAddress)} <button class="icon" data-copy="${esc(r.gasAddress)}" title="Copy">⧉</button></span></div>
        <div class="kv"><span>Balance</span><span class="mono" id="gas-balance">…</span></div>
        ${net.faucet ? `<p>${link(net.faucet, 'Get free test ETH from the faucet ↗')}</p>` : ''}
      </section>
      <section class="card" id="send-card">
        <h2>Send from vault</h2>
        <form id="send-form" autocomplete="off">
          <label>To <input id="send-to" placeholder="0x…" required></label>
          <div class="row">
            <label class="grow">Amount <input id="send-amount" inputmode="decimal" placeholder="0.001" required></label>
            <label>Asset <select id="send-asset"><option value="eth">ETH</option>${net.usdg ? '<option value="usdg">USDG</option>' : ''}</select></label>
          </div>
          <button class="primary" id="send-review" type="submit">Review</button>
        </form>
        <div id="send-preview"></div>
        <div class="status" id="send-status"></div>
      </section>
      <section class="card" id="allowance-card">
        <h2>Agent allowance</h2>
        <p class="muted">Let one ordinary key (for example an AI agent) spend up to a daily limit of one asset until an end date. Revoke it with one signature.</p>
        <div id="allowance-now" class="kv-block">…</div>
        <form id="allow-form" autocomplete="off">
          <label>Agent address <input id="al-agent" placeholder="0x…" required></label>
          <div class="row">
            <label class="grow">Daily limit <input id="al-daily" inputmode="decimal" placeholder="0.001" required></label>
            <label>Asset <select id="al-asset"><option value="eth">ETH</option>${net.usdg ? '<option value="usdg">USDG</option>' : ''}</select></label>
            <label>Days <input id="al-days" type="number" min="1" max="365" value="30" required></label>
          </div>
          <div class="row">
            <button class="primary" id="al-set" type="submit">Sign and set allowance</button>
            <button class="ghost danger" id="al-revoke" type="button">Revoke allowance</button>
          </div>
        </form>
        <div class="status" id="allow-status"></div>
      </section>
      <section class="card" id="key-card">
        <h2>Owner key</h2>
        <div class="kv"><span>Algorithm</span><span>ML-DSA-65 · FIPS 204 · NIST level 3</span></div>
        <div class="kv"><span>Key id</span><span class="mono" id="key-id">${esc(short(keccak256(r.ownerPublicKey)))}</span></div>
        <div class="kv"><span>Public key</span><span>1,952 bytes · signature ${SIGNATURE_BYTES.toLocaleString()} bytes</span></div>
        <p class="muted">Rotation replaces the key that controls the vault. The address, balances and allowance stay. Signatures from the old key stop working.</p>
        <label class="check"><input type="checkbox" id="rot-register"> Also register the new key (≈25M gas once, makes later actions much cheaper)</label>
        <button class="ghost" id="rotate">Rotate owner key</button>
        <div class="status" id="rotate-status"></div>
      </section>
      <section class="card wide" id="activity-card">
        <div class="card-head"><h2>Activity</h2><button class="ghost small" id="refresh">Refresh</button></div>
        <ul id="activity" class="activity"><li class="muted">…</li></ul>
      </section>
      <section class="card wide" id="settings-card">
        <h2>Backup and settings</h2>
        <div class="row">
          <button class="primary" id="backup">Download backup</button>
          <span class="muted" id="backup-when">${r.lastBackupAt ? `Last backup ${esc(new Date(r.lastBackupAt).toLocaleString())}` : 'No backup downloaded yet.'}</span>
        </div>
        <form id="settings-form" autocomplete="off">
          <label>RPC URL <span class="muted">(chain ${esc(net.chainId)})</span> <input id="set-rpc" value="${esc(net.rpcUrl)}"></label>
          <label>Vault factory <input id="set-factory" value="${esc(net.factory ?? '')}" placeholder="0x…"></label>
          <label>USDG token <input id="set-usdg" value="${esc(net.usdg ?? '')}" placeholder="0x… (optional)"></label>
          <label>ETH price in USD <span class="muted">(optional, only used to show fee estimates; never fetched)</span>
            <input id="set-price" inputmode="decimal" value="${esc(r.ethUsd ?? '')}" placeholder="e.g. 1600"></label>
          <button class="ghost" id="save-settings" type="submit">Save settings</button>
        </form>
        <div class="status" id="settings-status"></div>
        <button class="link danger" id="remove">Remove from this device</button>
      </section>
    </div>`,
    { locked: false },
  );

  $('#backup-now')?.addEventListener('click', () => {
    downloadBackup();
    $('#backup-notice').remove();
  });
  $('#backup').addEventListener('click', () => {
    downloadBackup();
    $('#backup-when').textContent = `Last backup ${new Date().toLocaleString()}`;
  });
  $('#remove').addEventListener('click', removeFromDevice);
  $('#refresh').addEventListener('click', refresh);
  bindSend();
  bindAllowance();
  bindRotate();
  bindSettings();
}

// ------------------------------------------------------------------ data

async function refresh() {
  const { publicClient } = S.c;
  const r = S.record;
  try {
    const gas = await publicClient.getBalance({ address: r.gasAddress });
    $('#gas-balance').textContent = `${fmt(gas)} ETH`;
    S.gasBalance = gas;
  } catch (e) {
    $('#gas-balance').textContent = `RPC error: ${explainError(e)}`;
  }
  if (!r.vault) return renderNoVault();
  try {
    const tokens = r.net.usdg ? [r.net.usdg] : [];
    S.info = await vaultInfo(publicClient, r.vault.address, tokens);
    if (r.net.usdg) {
      S.usdgDecimals = await publicClient.readContract({ address: r.net.usdg, abi: erc20Abi, functionName: 'decimals' }).catch(() => 6);
    }
    renderVault();
    renderAllowance();
    loadActivity();
  } catch (e) {
    $('#vault-body').innerHTML = `<div class="status error">${esc(explainError(e))}</div>`;
  }
}

function renderNoVault() {
  const net = S.record.net;
  $('#vault-body').innerHTML = `
    <p class="muted">No vault yet. Creating one deploys a small contract that stores your 1,952-byte public key. Your gas account pays (≈0.65M gas).</p>
    ${net.factory ? '' : '<div class="status error">No vault factory is configured for this network. Set it under Backup and settings.</div>'}
    <form id="create-vault-form" autocomplete="off">
      <label>Existing verifier address <span class="muted">(optional)</span> <input id="cv-verifier" placeholder="0x… leave empty for the default"></label>
      <label class="check"><input type="checkbox" id="cv-register"> Register the key now (≈25M gas once; owner actions then cost ≈4M instead of ≈21M)</label>
      <button class="primary" id="cv-btn" type="submit" ${net.factory ? '' : 'disabled'}>Create vault</button>
    </form>
    <div class="status" id="cv-status"></div>`;
  $('#create-vault-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#cv-btn'), '#cv-status', 'Creating vault…', async () => {
      const { publicClient, walletClient } = S.c;
      if (!S.gasBalance) throw new Error('Your gas account has no ETH. Fund it first.');
      const v = $('#cv-verifier').value.trim();
      if (v && !isAddress(v)) throw new Error('Verifier address is not valid.');
      const { vault, receipt } = await createVault(walletClient, publicClient, {
        factory: net.factory,
        publicKey: S.record.ownerPublicKey,
        verifier: v ? getAddress(v) : zeroAddress,
      });
      const block = receipt?.blockNumber ?? (await publicClient.getBlockNumber());
      S.record.vault = { address: vault, createdBlock: block.toString() };
      await saveRecord(S.record);
      if ($('#cv-register').checked) {
        setStatus('#cv-status', '<span class="spinner"></span> Registering key (≈25M gas)…');
        await registerOwnerKey(walletClient, publicClient, vault);
      }
      await refresh();
      return `Vault created at <span class="mono">${esc(vault)}</span>.`;
    });
  });
}

function renderVault() {
  const i = S.info;
  const net = S.record.net;
  const usdg = net.usdg ? i.tokenBalances[net.usdg] : null;
  const capWarn = isMainnetBeta(net.chainId) && i.eth > MAINNET_BETA_CAP_WEI;
  $('#vault-body').innerHTML = `
    <div class="kv"><span>Address</span><span class="mono" id="vault-address">${esc(i.vault)} <button class="icon" data-copy="${esc(i.vault)}" title="Copy">⧉</button></span></div>
    <div class="balances">
      <div><div class="big mono" id="vault-eth">${fmt(i.eth)}</div><div class="muted">ETH</div></div>
      ${usdg !== null ? `<div><div class="big mono" id="vault-usdg">${fmt(usdg, S.usdgDecimals, 2)}</div><div class="muted">USDG</div></div>` : ''}
    </div>
    ${capWarn ? '<div class="status error">Above the 0.05 ETH mainnet cap.</div>' : ''}
    <div class="kv"><span>Owner key</span><span id="key-registered">${i.registered ? '<span class="tag ok">registered</span> owner actions ≈4M gas' : '<span class="tag">not registered</span> owner actions ≈21M gas'}</span></div>
    <div class="kv"><span>Nonce</span><span class="mono">${i.nonce}</span></div>
    <p>${link(explorerAddr(net, i.vault), 'View on explorer ↗')}</p>
    <form id="fund-form" class="row" autocomplete="off">
      <input id="fund-amount" class="grow" inputmode="decimal" placeholder="ETH from gas account">
      <button class="ghost" id="fund-btn" type="submit">Move to vault</button>
      ${i.registered ? '' : '<button class="ghost" id="register-btn" type="button">Register key</button>'}
    </form>
    <div class="status" id="vault-status"></div>`;
  $('#fund-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#fund-btn'), '#vault-status', 'Sending…', async () => {
      const amount = parseEther($('#fund-amount').value.trim() || '0');
      if (amount <= 0n) throw new Error('Enter an amount.');
      const rc = await fundVault(S.c.walletClient, S.c.publicClient, i.vault, amount);
      await refresh();
      return `Moved ${fmt(amount)} ETH. ${link(explorerTx(net, rc.transactionHash), 'Transaction ↗')}`;
    });
  });
  $('#register-btn')?.addEventListener('click', (e) =>
    run(e.target, '#vault-status', 'Registering key (≈25M gas)…', async () => {
      await registerOwnerKey(S.c.walletClient, S.c.publicClient, i.vault);
      await refresh();
      return 'Key registered. Owner actions are now much cheaper.';
    }),
  );
}

function renderAllowance() {
  const { allowance: a, remainingToday } = S.info;
  const el = $('#allowance-now');
  if (a.agent === zeroAddress) {
    el.innerHTML = '<span class="muted" id="allowance-state">No allowance set.</span>';
    $('#al-revoke').disabled = true;
    return;
  }
  const usdg = S.record.net.usdg;
  const isUsdg = usdg && a.asset.toLowerCase() === usdg.toLowerCase();
  const sym = isEth(a.asset) ? 'ETH' : isUsdg ? 'USDG' : short(a.asset);
  const dec = isEth(a.asset) ? 18 : S.usdgDecimals;
  const ended = Number(a.expiry) * 1000 < Date.now();
  el.innerHTML = `
    <div class="kv"><span>Agent</span><span class="mono" id="allowance-state">${esc(a.agent)}</span></div>
    <div class="kv"><span>Daily limit</span><span>${fmt(a.dailyLimit, dec)} ${sym} · <b>${fmt(remainingToday, dec)}</b> left today (resets 00:00 UTC)</span></div>
    <div class="kv"><span>Ends</span><span>${new Date(Number(a.expiry) * 1000).toLocaleString()} ${ended ? '<span class="tag">ended</span>' : ''}</span></div>`;
  $('#al-revoke').disabled = false;
}

function describeCall(target, value, data, vault) {
  const net = S.record.net;
  if (target.toLowerCase() === vault.toLowerCase()) {
    try {
      const { functionName, args } = decodeFunctionData({ abi: vaultAbi, data });
      if (functionName === 'setAllowance') return `Set agent allowance for ${short(args[0])}`;
      if (functionName === 'revokeAllowance') return 'Revoked agent allowance';
      if (functionName === 'rotateOwnerKey') return 'Rotated owner key';
    } catch {
      /* fallthrough */
    }
    return 'Vault call';
  }
  if (!data || data === '0x') return `Sent ${fmt(value)} ETH to ${short(target)}`;
  try {
    const { functionName, args } = decodeFunctionData({ abi: erc20Abi, data });
    if (functionName === 'transfer') {
      const isUsdg = net.usdg && target.toLowerCase() === net.usdg.toLowerCase();
      return `Sent ${fmt(args[1], isUsdg ? S.usdgDecimals : 18)} ${isUsdg ? 'USDG' : short(target)} to ${short(args[0])}`;
    }
  } catch {
    /* not ERC-20 */
  }
  return `Called ${short(target)}${value ? ` with ${fmt(value)} ETH` : ''}`;
}

async function loadActivity() {
  const ul = $('#activity');
  const { publicClient } = S.c;
  const vault = S.record.vault.address;
  try {
    const logs = await publicClient.getLogs({ address: vault, events: eventsAbi, fromBlock: BigInt(S.record.vault.createdBlock ?? 0) });
    const recent = logs.slice(-20).reverse();
    if (!recent.length) {
      ul.innerHTML = '<li class="muted">No activity yet.</li>';
      return;
    }
    const items = [];
    for (const l of recent) {
      let text;
      if (l.eventName === 'Received') text = `Received ${fmt(l.args.amount)} ETH from ${short(l.args.from)}`;
      else if (l.eventName === 'AgentPayment') {
        const isEthAsset = isEth(l.args.asset);
        text = `Agent paid ${fmt(l.args.amount, isEthAsset ? 18 : S.usdgDecimals)} ${isEthAsset ? 'ETH' : 'USDG'} to ${short(l.args.to)}`;
      } else {
        try {
          const tx = await publicClient.getTransaction({ hash: l.transactionHash });
          const { args } = decodeFunctionData({ abi: vaultAbi, data: tx.input });
          text = describeCall(args[0], args[1], args[2], vault);
        } catch {
          text = `Owner action #${l.args.nonce} to ${short(l.args.target)}`;
        }
      }
      items.push(`<li><span>${esc(text)}</span><span class="muted mono">${link(explorerTx(S.record.net, l.transactionHash), `block ${l.blockNumber}`)}</span></li>`);
    }
    ul.innerHTML = items.join('');
  } catch (e) {
    ul.innerHTML = `<li class="muted">Could not load activity: ${esc(explainError(e))}</li>`;
  }
}

// ------------------------------------------------------------------ owner actions

function requireVault() {
  if (!S.record.vault) throw new Error('Create a vault first.');
  if (!S.gasBalance) throw new Error('Your gas account has no ETH to pay the fee.');
  return S.record.vault.address;
}

/** Prepare + sign + estimate. Returns { signed, gas, fee }. */
async function prepareSigned(params) {
  const { publicClient, walletClient } = S.c;
  const action = await prepareAction(publicClient, params);
  const signed = signAction(action, hexToBytes(S.secrets.ownerSeed));
  const gas = await publicClient.estimateContractGas({
    address: signed.vault,
    abi: vaultAbi,
    functionName: 'execute',
    args: [signed.target, signed.value, signed.data, signed.gasLimit, signed.deadline, signed.signature],
    account: walletClient.account,
  });
  const fee = gas * (await publicClient.getGasPrice());
  return { signed, gas, fee };
}

function feeText(fee) {
  const usd = Number(S.record.ethUsd);
  return `${fmt(fee, 18, 8)} ETH${usd > 0 ? ` ≈ $${(Number(formatEther(fee)) * usd).toFixed(4)}` : ''}`;
}

async function signAndSend(params, statusEl, what) {
  const { signed, gas, fee } = await prepareSigned(params);
  setStatus(statusEl, `<span class="spinner"></span> Signed (${SIGNATURE_BYTES.toLocaleString()} bytes). Sending, ≈${gas.toLocaleString()} gas, ${feeText(fee)}…`);
  const rc = await submitAction(S.c.walletClient, S.c.publicClient, signed);
  await refresh();
  return `${esc(what)} ${link(explorerTx(S.record.net, rc.transactionHash), 'Transaction ↗')} · ${rc.gasUsed.toLocaleString()} gas`;
}

function bindSend() {
  $('#send-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const st = '#send-status';
    const preview = $('#send-preview');
    run($('#send-review'), st, 'Preparing and signing…', async () => {
      const vault = requireVault();
      const to = $('#send-to').value.trim();
      if (!isAddress(to)) throw new Error('Recipient address is not valid.');
      const asset = $('#send-asset').value;
      const amountText = $('#send-amount').value.trim();
      let params;
      let label;
      if (asset === 'eth') {
        const v = parseEther(amountText || '0');
        if (v <= 0n) throw new Error('Enter an amount.');
        params = transferEthParams(vault, getAddress(to), v);
        label = `${fmt(v)} ETH`;
      } else {
        const v = parseUnits(amountText || '0', S.usdgDecimals);
        if (v <= 0n) throw new Error('Enter an amount.');
        params = transferTokenParams(vault, S.record.net.usdg, getAddress(to), v);
        label = `${fmt(v, S.usdgDecimals)} USDG`;
      }
      S.pending = await prepareSigned(params);
      const { signed, gas, fee } = S.pending;
      preview.innerHTML = `
        <div class="preview" id="send-preview-box">
          <div class="kv"><span>Send</span><span><b>${esc(label)}</b> to <span class="mono">${esc(short(getAddress(to)))}</span></span></div>
          <div class="kv"><span>Digest</span><span class="mono small">${esc(signed.digest)}</span></div>
          <div class="kv"><span>Nonce · valid until</span><span>${signed.nonce} · ${new Date(Number(signed.deadline) * 1000).toLocaleTimeString()}</span></div>
          <div class="kv"><span>Signature</span><span>ML-DSA-65, ${SIGNATURE_BYTES.toLocaleString()} bytes, checked locally</span></div>
          <div class="kv"><span>Network fee</span><span>≈${gas.toLocaleString()} gas · ${esc(feeText(fee))} (paid by gas account)</span></div>
          <div class="row"><button class="primary" id="send-confirm">Sign and send</button><button class="ghost" id="send-cancel">Cancel</button></div>
        </div>`;
      $('#send-cancel').addEventListener('click', () => {
        S.pending = null;
        preview.innerHTML = '';
        setStatus(st, '');
      });
      $('#send-confirm').addEventListener('click', (ev) =>
        run(ev.target, st, 'Sending…', async () => {
          const rc = await submitAction(S.c.walletClient, S.c.publicClient, S.pending.signed);
          S.pending = null;
          preview.innerHTML = '';
          $('#send-form').reset();
          await refresh();
          return `Sent ${esc(label)}. ${link(explorerTx(S.record.net, rc.transactionHash), 'Transaction ↗')} · ${rc.gasUsed.toLocaleString()} gas`;
        }),
      );
      return 'Review the details, then sign and send.';
    });
  });
}

function bindAllowance() {
  $('#allow-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#al-set'), '#allow-status', 'Signing…', async () => {
      const vault = requireVault();
      const agent = $('#al-agent').value.trim();
      if (!isAddress(agent)) throw new Error('Agent address is not valid.');
      const assetSel = $('#al-asset').value;
      const asset = assetSel === 'eth' ? zeroAddress : S.record.net.usdg;
      const dailyLimit = parseUnits($('#al-daily').value.trim() || '0', assetSel === 'eth' ? 18 : S.usdgDecimals);
      if (dailyLimit <= 0n) throw new Error('Enter a daily limit.');
      const days = Number($('#al-days').value);
      const params = setAllowanceParams(vault, { agent: getAddress(agent), asset, dailyLimit, days }, S.record.net.chainId);
      return signAndSend(params, '#allow-status', 'Allowance set.');
    });
  });
  $('#al-revoke').addEventListener('click', (e) => {
    if (!confirm('Revoke the agent allowance? The agent can no longer spend from this vault.')) return;
    run(e.target, '#allow-status', 'Signing…', async () => signAndSend(revokeAllowanceParams(requireVault()), '#allow-status', 'Allowance revoked.'));
  });
}

function bindRotate() {
  $('#rotate').addEventListener('click', (e) => {
    if (!confirm('Rotate the owner key? A new ML-DSA-65 key will control this vault. Download a new backup afterwards: old backups will no longer control the vault.')) return;
    const st = '#rotate-status';
    run(e.target, st, 'Rotating…', async () => {
      const vault = requireVault();
      const { publicClient, walletClient } = S.c;
      // Persist the new key BEFORE the transaction, so a closed tab cannot lose it.
      const next = newSecretsOwnerOnly();
      S.secrets.pendingOwnerSeed = next;
      await persist();
      const newPk = ownerPublicKeyOf(next);
      if ($('#rot-register').checked) {
        setStatus(st, '<span class="spinner"></span> Registering the new key (≈25M gas)…');
        await registerPublicKey(walletClient, publicClient, S.info.verifier, newPk);
      }
      const msg = await signAndSend(rotateKeyParams(vault, newPk), st, 'Owner key rotated.');
      S.secrets.ownerSeed = next;
      delete S.secrets.pendingOwnerSeed;
      await persist();
      $('#key-id').textContent = short(keccak256(S.record.ownerPublicKey));
      return `${msg}<br><b>Download a new backup now.</b>`;
    });
  });
}

function newSecretsOwnerOnly() {
  return newSecrets().ownerSeed;
}

/** If a rotation was interrupted, settle which key the vault actually uses. */
async function reconcileRotation() {
  const pending = S.secrets?.pendingOwnerSeed;
  if (!pending || !S.record.vault) return;
  try {
    const onchain = await S.c.publicClient.readContract({ address: S.record.vault.address, abi: vaultAbi, functionName: 'ownerKeyId' });
    if (onchain === keccak256(ownerPublicKeyOf(pending))) S.secrets.ownerSeed = pending;
    if (onchain === keccak256(ownerPublicKeyOf(S.secrets.ownerSeed))) {
      delete S.secrets.pendingOwnerSeed;
      await persist();
    }
  } catch {
    /* try again next unlock */
  }
}

function bindSettings() {
  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run($('#save-settings'), '#settings-status', 'Checking…', async () => {
      const net = S.record.net;
      const rpc = $('#set-rpc').value.trim();
      const factory = $('#set-factory').value.trim();
      const usdg = $('#set-usdg').value.trim();
      const price = $('#set-price').value.trim();
      if (factory && !isAddress(factory)) throw new Error('Factory address is not valid.');
      if (usdg && !isAddress(usdg)) throw new Error('USDG address is not valid.');
      if (price && !(Number(price) > 0)) throw new Error('ETH price must be a positive number.');
      if (rpc !== net.rpcUrl) await probe(rpc, net.chainId);
      net.rpcUrl = rpc;
      net.factory = factory ? getAddress(factory) : null;
      net.usdg = usdg ? getAddress(usdg) : null;
      S.record.ethUsd = price || null;
      await saveRecord(S.record);
      S.c = clients(net, S.secrets.gasKey);
      viewMain(false);
      await refresh();
      return 'Saved.';
    });
  });
}

// ------------------------------------------------------------------ boot

app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (b) navigator.clipboard?.writeText(b.dataset.copy).then(() => (b.textContent = '✓'));
});

(async () => {
  try {
    S.record = await loadRecord();
  } catch (e) {
    app.innerHTML = `<p class="status error">This browser blocks local storage (IndexedDB): ${esc(e.message)}</p>`;
    return;
  }
  if (S.record) viewLocked();
  else viewOnboarding();
})();
