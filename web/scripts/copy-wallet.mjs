// Copies the Phase 3 single-file wallet into the static site (/app/ and a download).
import { copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const src = new URL('../../wallet/dist/index.html', import.meta.url);
if (!existsSync(src)) {
  console.warn('[copy-wallet] wallet/dist/index.html not found; run `npm run build` in ../wallet first. Skipping.');
  process.exit(0);
}
await mkdir(new URL('../public/app/', import.meta.url), { recursive: true });
await mkdir(new URL('../public/downloads/', import.meta.url), { recursive: true });
await copyFile(src, new URL('../public/app/index.html', import.meta.url));
await copyFile(src, new URL('../public/downloads/quorlock-wallet.html', import.meta.url));
// pq installers, served at quorlock.xyz/install.sh and /install.ps1
for (const f of ['install.sh', 'install.ps1']) await copyFile(new URL('../../agent/' + f, import.meta.url), new URL('../public/' + f, import.meta.url));
console.log('[copy-wallet] wallet copied to public/app/ and public/downloads/');
