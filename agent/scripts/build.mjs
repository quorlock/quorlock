// Bundles the CLI into one CommonJS file, then into a standalone executable with
// Node's single executable application support (node --build-sea, Node >= 25.5).
//   node scripts/build.mjs            -> dist/pq.cjs + dist/pq-<os>-<arch>[.exe] + .sha256
//   node scripts/build.mjs --bundle   -> dist/pq.cjs only
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

const bundle = path.join(dist, 'pq.cjs');
await build({
  entryPoints: [path.join(root, 'bin', 'pq.mjs')],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
console.log(`bundle   ${path.relative(root, bundle)} (${(fs.statSync(bundle).size / 1024).toFixed(0)} KB)`);

if (process.argv.includes('--bundle')) process.exit(0);

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 25 || (major === 25 && minor < 5)) {
  console.error(`node --build-sea needs Node >= 25.5 (this is ${process.version}). The bundle above runs with any Node >= 22: node dist/pq.cjs`);
  process.exit(1);
}

const osName = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform] ?? process.platform;
const exe = path.join(dist, `pq-${osName}-${process.arch}${process.platform === 'win32' ? '.exe' : ''}`);
// The SEA loader does not accept a shebang line.
const seaMain = path.join(dist, 'sea-main.cjs');
fs.writeFileSync(seaMain, fs.readFileSync(bundle, 'utf8').replace(/^(#![^\n]*\n)+/, ''));
const seaConfig = path.join(dist, 'sea-config.json');
fs.writeFileSync(seaConfig, JSON.stringify({ main: seaMain, output: exe, disableExperimentalSEAWarning: true, useCodeCache: false }, null, 2));
const r = spawnSync(process.execPath, ['--build-sea', seaConfig], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status ?? 1);
if (process.platform === 'darwin') {
  // The copied node binary's signature is invalid after injection; re-sign ad hoc.
  spawnSync('codesign', ['--sign', '-', '--force', exe], { stdio: 'inherit' });
}
if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);

const sha = crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
fs.writeFileSync(`${exe}.sha256`, `${sha}  ${path.basename(exe)}\n`);
console.log(`binary   ${path.relative(root, exe)} (${(fs.statSync(exe).size / 1024 / 1024).toFixed(1)} MB)`);
console.log(`sha256   ${sha}`);
