#!/usr/bin/env node
import { main } from '../src/cli.mjs';

main().then(
  (code) => process.exit(code ?? 0),
  (err) => { process.stderr.write(`pq: ${err?.stack || err}\n`); process.exit(1); },
);
