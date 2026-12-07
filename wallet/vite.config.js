import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Builds dist/index.html: one self-contained file (JS + CSS inlined) that runs offline.
export default defineConfig({
  plugins: [viteSingleFile()],
  resolve: {
    // signer/lib is shared with the CLI; make it use this package's copies of the libraries.
    dedupe: ['viem', '@noble/post-quantum'],
  },
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 2000 },
  server: { fs: { allow: ['..'] } },
});
