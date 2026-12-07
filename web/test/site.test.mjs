// Smoke test for the static export: serves out/, opens every route in headless Chrome,
// fails on console errors, and exercises the in-browser crypto (playground, benchmark, hero demo).
// Run `npm run build` first. Screenshots: SHOTS_DIR=/some/dir npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const OUT = fileURLToPath(new URL('../out/', import.meta.url));
const SHOTS = process.env.SHOTS_DIR;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const ROUTES = ['/', '/docs/', '/try/', '/benchmark/', '/tokenomics/', '/terms/', '/privacy/', '/refunds/', '/app/index.html'];

const chromePath = () =>
  [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
   '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));

let server, base, browser;

before(async () => {
  if (!existsSync(join(OUT, 'index.html'))) throw new Error('run `npm run build` first');
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = join(OUT, p);
    try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch { f = join(OUT, '404.html'); res.statusCode = 404; }
    try { res.setHeader('content-type', TYPES[extname(f)] ?? 'application/octet-stream'); res.end(await readFile(f)); }
    catch { res.statusCode = 404; res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const exe = chromePath();
  if (!exe) throw new Error('no Chrome/Edge found; set CHROME_PATH');
  browser = await chromium.launch({ executablePath: exe, headless: true });
});

after(async () => { await browser?.close(); server?.close(); });

async function open(path, viewport = { width: 1366, height: 900 }) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    // The gas-price fetch to the public RPC may be blocked offline; the calculator falls back by design.
    if (m.type() === 'error' && !/rpc\.mainnet\.chain\.robinhood\.com|Failed to load resource/.test(m.text())) errors.push(m.text());
  });
  await page.goto(base + path, { waitUntil: 'networkidle' });
  return { page, errors };
}

async function shot(page, name) {
  if (!SHOTS) return;
  // scroll through so scroll-triggered reveals have fired before the full-page capture
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 50)); }
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 100));
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
}

test('every route renders without console errors', async () => {
  for (const r of ROUTES) {
    const { page, errors } = await open(r);
    assert.ok((await page.locator('h1, h2').count()) > 0, `${r} has a heading`);
    assert.deepEqual(errors, [], `${r} console errors`);
    if (r !== '/app/index.html') await shot(page, r === '/' ? 'home' : r.replaceAll('/', ''));
    await page.close();
  }
});

test('hero demo makes a real 3,309-byte signature', async () => {
  const { page } = await open('/');
  await page.getByText('3,309 bytes').first().waitFor({ timeout: 20_000 });
  await page.getByText('✓ signature valid').waitFor({ timeout: 20_000 });
  await page.close();
});

test('landing has all sections and the pricing toggle works', async () => {
  const { page } = await open('/');
  for (const id of ['product', 'how', 'access', 'use-cases', 'costs', 'limits', 'pricing', 'agent', 'download', 'faq']) {
    assert.equal(await page.locator(`#${id}`).count(), 1, `section #${id}`);
  }
  await page.getByRole('button', { name: /Yearly/ }).click();
  await page.getByText('$200').waitFor();
  await page.getByText('How far does your gas account go?').waitFor();
  await page.close();
});

test('playground: keygen, sign, verify, tamper', async () => {
  const { page } = await open('/try/');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.getByText('public key · 1,952 bytes').waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
  await page.getByText('signature · 3,309 bytes').waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByText('✓ Valid signature').waitFor();
  await page.locator('#msg').fill('Send 100 ETH to the attacker');
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.getByText('✕ Invalid signature').waitFor();
  await shot(page, 'try-run');
  await page.close();
});

test('benchmark: live timing renders a chart and a table view', async () => {
  const { page } = await open('/benchmark/');
  await page.getByRole('button', { name: /Measure on this device/ }).click();
  await page.getByText('ML-DSA-65 in this browser, median').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'table' }).first().click();
  await page.getByRole('cell', { name: 'Register a key' }).waitFor();
  await shot(page, 'benchmark-run');
  await page.close();
});

test('static HTML is readable without JavaScript', async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base + '/', { waitUntil: 'load' });
  const hidden = await page.evaluate(() =>
    [...document.querySelectorAll('h2, h3')].filter((e) => {
      for (let n = e; n; n = n.parentElement) if (getComputedStyle(n).opacity === '0') return true;
      return false;
    }).length);
  assert.equal(hidden, 0, 'headings hidden without JS');
  await ctx.close();
});

test('mobile layout has no horizontal overflow', async () => {
  for (const r of ['/', '/docs/', '/try/', '/benchmark/']) {
    const { page } = await open(r, { width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${r} overflows by ${overflow}px`);
    if (r === '/') await shot(page, 'home-mobile');
    await page.close();
  }
});
