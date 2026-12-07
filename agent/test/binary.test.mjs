// Runs the compiled binary (npm run build) through a full tool loop. Skipped when it is not built.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mockServer, openaiReply, tempProject } from './helpers.mjs';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const osName = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
const exe = path.join(dist, `pq-${osName}-${process.arch}${process.platform === 'win32' ? '.exe' : ''}`);

test('compiled binary: search tool loop against a mock provider', { skip: !fs.existsSync(exe) && 'binary not built (npm run build)' }, async () => {
  const server = await mockServer((req, body, n) => n === 1
    ? openaiReply({ content: '', tool_calls: [{ id: 'a', type: 'function', function: { name: 'search', arguments: '{"pattern":"agentPay","glob":"**/*.sol"}' } }] }, 'tool_calls')
    : openaiReply({ content: `result: ${body.messages.at(-1).content}` }));
  try {
    const root = tempProject({ 'src/Vault.sol': 'function agentPay() external {}\n', 'x.js': 'agentPay' });
    const child = spawn(exe, ['--provider', 'custom', '--model', 'm', '--cwd', root, '-p', 'where is agentPay'], {
      env: { ...process.env, PQ_CUSTOM_BASE_URL: server.url, PQ_CONFIG_DIR: tempProject({}), NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const code = await new Promise((r) => child.on('close', r));
    assert.equal(code, 0, out);
    assert.match(out, /result: src\/Vault\.sol:1: function agentPay\(\) external \{\}/);
  } finally { await server.close(); }
});
