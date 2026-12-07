#!/usr/bin/env node
// Quorlock admin API: lets the site owner change the $QUOR contract address and the X link.
//
// Public reads never reach this process: it writes site-config.json, which nginx serves as a
// static file. Only the three POST routes below are proxied here.
//
//   node server.mjs --set-password      reads the new password from ADMIN_PASSWORD (or stdin)
//   node server.mjs                     serves on 127.0.0.1:$PORT (default 3410)
//
// Files (DATA_DIR, default /var/lib/quorlock):
//   admin.json        scrypt hash of the admin password, mode 600
//   site-config.json  { ticker, ca, x, updatedAt }, world-readable for nginx

import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const DATA_DIR = process.env.DATA_DIR ?? '/var/lib/quorlock';
const PORT = Number(process.env.PORT ?? 3410);
const AUTH_FILE = join(DATA_DIR, 'admin.json');
const CONFIG_FILE = join(DATA_DIR, 'site-config.json');
const TICKER = '$QUOR';
const DEFAULT_X = 'https://x.com/quorlockapp';
const MIN_PASSWORD = 10;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

// ------------------------------------------------------------------ validation

const EVM = /^0x[0-9a-fA-F]{40}$/;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/; // Solana-style mints, in case the token lives there
export function cleanCA(v) {
  const s = String(v ?? '').trim();
  if (s === '') return '';
  if (EVM.test(s) || BASE58.test(s)) return s;
  throw new Error('Contract address must be a 0x… EVM address (40 hex characters) or a base58 address.');
}
export function cleanX(v) {
  let s = String(v ?? '').trim();
  if (s === '') return DEFAULT_X;
  s = s.replace(/^@/, '');
  if (/^[A-Za-z0-9_]{1,15}$/.test(s)) return `https://x.com/${s}`;
  const m = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/.exec(s);
  if (m) return `https://x.com/${m[1]}`;
  throw new Error('X must be a handle like @quorlockapp or a link like https://x.com/quorlockapp.');
}

// ------------------------------------------------------------------ storage

function writeAtomic(file, data, mode) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data, { mode });
  chmodSync(tmp, mode);
  renameSync(tmp, file);
}
function readConfig() {
  try {
    const j = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
    return { ticker: TICKER, ca: cleanCA(j.ca), x: cleanX(j.x), updatedAt: j.updatedAt ?? null };
  } catch {
    return { ticker: TICKER, ca: '', x: DEFAULT_X, updatedAt: null };
  }
}
function saveConfig(c) {
  const out = { ticker: TICKER, ca: c.ca, x: c.x, updatedAt: new Date().toISOString() };
  writeAtomic(CONFIG_FILE, JSON.stringify(out, null, 2) + '\n', 0o644);
  return out;
}

function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32, SCRYPT);
  return { alg: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: salt.toString('hex'), hash: hash.toString('hex') };
}
function setPassword(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`);
  writeAtomic(AUTH_FILE, JSON.stringify(hashPassword(pw)) + '\n', 0o600);
}
function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length === 0 || pw.length > 256) return false;
  const a = JSON.parse(readFileSync(AUTH_FILE, 'utf8'));
  const got = scryptSync(pw, Buffer.from(a.salt, 'hex'), 32, { N: a.N, r: a.r, p: a.p, maxmem: SCRYPT.maxmem });
  return timingSafeEqual(got, Buffer.from(a.hash, 'hex'));
}

// ------------------------------------------------------------------ rate limiting

// 5 wrong passwords lock that address for 15 minutes; 30 wrong passwords from anywhere lock everyone for an hour.
const perIp = new Map();
let global = { fails: 0, since: Date.now(), lockedUntil: 0 };
function locked(ip) {
  const now = Date.now();
  if (global.lockedUntil > now) return Math.ceil((global.lockedUntil - now) / 60000);
  const e = perIp.get(ip);
  if (e && e.lockedUntil > now) return Math.ceil((e.lockedUntil - now) / 60000);
  return 0;
}
function failed(ip) {
  const now = Date.now();
  const e = perIp.get(ip) ?? { fails: 0, lockedUntil: 0 };
  e.fails += 1;
  if (e.fails >= 5) { e.fails = 0; e.lockedUntil = now + 15 * 60000; }
  perIp.set(ip, e);
  if (now - global.since > 3600000) global = { fails: 0, since: now, lockedUntil: 0 };
  global.fails += 1;
  if (global.fails >= 30) global.lockedUntil = now + 3600000;
}
function succeeded(ip) { perIp.delete(ip); }

// ------------------------------------------------------------------ http

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 4096) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method !== 'POST' || !['/api/admin/login', '/api/admin/config', '/api/admin/password'].includes(url.pathname)) return send(res, 404, { error: 'Not found' });
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(res, 415, { error: 'Send JSON.' });
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || req.socket.remoteAddress);
  const wait = locked(ip);
  if (wait) return send(res, 429, { error: `Too many wrong passwords. Try again in ${wait} min.` });

  let body;
  try { body = await readBody(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
  if (!checkPassword(body.password)) { failed(ip); return send(res, 401, { error: 'Wrong password.' }); }
  succeeded(ip);

  try {
    if (url.pathname === '/api/admin/login') return send(res, 200, { ok: true, config: readConfig() });
    if (url.pathname === '/api/admin/config') {
      const c = saveConfig({ ca: cleanCA(body.ca), x: cleanX(body.x) });
      console.log(`[admin] config updated from ${ip}: ca=${c.ca || '(none)'} x=${c.x}`);
      return send(res, 200, { ok: true, config: c });
    }
    if (url.pathname === '/api/admin/password') {
      setPassword(body.newPassword);
      console.log(`[admin] password changed from ${ip}`);
      return send(res, 200, { ok: true });
    }
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
});

// ------------------------------------------------------------------ entry

if (process.argv.includes('--set-password')) {
  mkdirSync(DATA_DIR, { recursive: true });
  const pw = process.env.ADMIN_PASSWORD ?? readFileSync(0, 'utf8').trim();
  setPassword(pw);
  if (!existsSync(CONFIG_FILE)) saveConfig({ ca: '', x: DEFAULT_X });
  console.log(`password hash written to ${AUTH_FILE}`);
} else if (!process.env.ADMIN_NO_LISTEN) {
  if (!existsSync(AUTH_FILE)) { console.error(`no ${AUTH_FILE}: run with --set-password first`); process.exit(1); }
  if (!existsSync(CONFIG_FILE)) saveConfig({ ca: '', x: DEFAULT_X });
  server.listen(PORT, '127.0.0.1', () => console.log(`[admin] listening on 127.0.0.1:${PORT}, data in ${DATA_DIR}`));
}
