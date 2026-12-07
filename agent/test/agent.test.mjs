import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Session } from '../src/agent.mjs';
import { DEFAULT_CONFIG, parseTarget, saveConfig, loadConfig, configPath } from '../src/config.mjs';
import { supportsEffort, sanitizeAnthropicContent } from '../src/providers.mjs';
import { handleSlash } from '../src/cli.mjs';
import { mockServer, tempProject, fakeIO, openaiReply, anthropicReply } from './helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = (over = {}) => ({ ...structuredClone(DEFAULT_CONFIG), ...over });

test('OpenAI-compatible: tool loop with read_file, then a final answer', async () => {
  const server = await mockServer((req, body, n) => {
    if (n === 1) return openaiReply({ content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"hello.txt"}' } }] }, 'tool_calls');
    return openaiReply({ content: 'The file says hello.' });
  });
  try {
    const root = tempProject({ 'hello.txt': 'hello world' });
    const io = fakeIO();
    const s = new Session({ config: config({ provider: 'custom', models: { custom: 'm1' }, baseURLs: { custom: server.url } }), root, io, env: {} });
    const out = await s.run('what does hello.txt say?');
    assert.equal(out, 'The file says hello.');
    assert.equal(server.requests.length, 2);
    const first = server.requests[0].body;
    assert.equal(first.model, 'm1');
    assert.equal(first.messages[0].role, 'system');
    assert.ok(first.tools.some((t) => t.function.name === 'run_command'));
    const second = server.requests[1].body.messages;
    const toolMsg = second.find((m) => m.role === 'tool');
    assert.equal(toolMsg.tool_call_id, 'c1');
    assert.match(toolMsg.content, /hello world/);
    assert.equal(second.find((m) => m.role === 'assistant').tool_calls[0].function.name, 'read_file');
    assert.ok(!('authorization' in server.requests[0].headers), 'custom without key sends no auth header');
  } finally { await server.close(); }
});

test('OpenAI-compatible: API key is sent as a bearer token', async () => {
  const server = await mockServer(() => openaiReply({ content: 'ok' }));
  try {
    const s = new Session({ config: config({ provider: 'openai', baseURLs: { openai: server.url } }), root: tempProject({}), io: fakeIO(), env: { OPENAI_API_KEY: 'sk-test' } });
    await s.run('hi');
    assert.equal(server.requests[0].headers.authorization, 'Bearer sk-test');
    assert.equal(server.requests[0].body.model, 'gpt-5');
  } finally { await server.close(); }
});

test('Anthropic: tool_use -> tool_result, content passed back unchanged, fallbacks and effort sent', async () => {
  const thinking = { type: 'thinking', thinking: '', signature: 'sig-abc' };
  const server = await mockServer((req, body, n) => {
    if (n === 1) return anthropicReply([thinking, { type: 'text', text: 'Let me look.' }, { type: 'tool_use', id: 'tu1', name: 'list_files', input: {} }], 'tool_use');
    return anthropicReply([{ type: 'text', text: 'Two files.' }]);
  });
  try {
    const root = tempProject({ 'a.txt': '', 'b.txt': '' });
    const io = fakeIO();
    const s = new Session({ config: config({ provider: 'anthropic', baseURLs: { anthropic: server.url } }), root, io, env: { ANTHROPIC_API_KEY: 'sk-ant-test' } });
    const out = await s.run('list files');
    assert.equal(out, 'Two files.');
    const [r1, r2] = server.requests;
    assert.equal(r1.url.split('?')[0], '/v1/messages');
    assert.ok(r1.headers['x-api-key'] === 'sk-ant-test' || r1.headers.authorization === 'Bearer sk-ant-test', 'API key sent');
    assert.match(r1.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    assert.equal(r1.body.model, 'claude-opus-5-5');
    assert.equal(r1.body.fallbacks, 'default');
    assert.deepEqual(r1.body.output_config, { effort: 'high' });
    assert.equal(r1.body.tools[0].input_schema.type, 'object');
    assert.ok(!('thinking' in r1.body), 'thinking left at the model default');
    // Second request: assistant content echoed exactly, then ONE user message with the tool_result.
    const msgs = r2.body.messages;
    assert.deepEqual(msgs[1], { role: 'assistant', content: [thinking, { type: 'text', text: 'Let me look.' }, { type: 'tool_use', id: 'tu1', name: 'list_files', input: {} }] });
    assert.equal(msgs[2].role, 'user');
    assert.equal(msgs[2].content.length, 1);
    assert.equal(msgs[2].content[0].type, 'tool_result');
    assert.equal(msgs[2].content[0].tool_use_id, 'tu1');
    assert.match(msgs[2].content[0].content, /a\.txt/);
  } finally { await server.close(); }
});

test('Anthropic: older model gets no fallbacks/effort; refusal is reported', async () => {
  const server = await mockServer(() => anthropicReply([], 'refusal', { stop_details: { type: 'refusal', category: 'cyber', explanation: 'nope' } }));
  try {
    const io = fakeIO();
    const s = new Session({ config: config({ provider: 'anthropic', models: { anthropic: 'claude-haiku-4-5' }, baseURLs: { anthropic: server.url } }), root: tempProject({}), io, env: { ANTHROPIC_API_KEY: 'k' } });
    await s.run('x');
    const body = server.requests[0].body;
    assert.ok(!('fallbacks' in body));
    assert.ok(!('output_config' in body));
    assert.ok(!server.requests[0].headers['anthropic-beta']);
    assert.ok(io.log.some((l) => /refused \(cyber\): nope/.test(l)));
  } finally { await server.close(); }
});

test('fallback chain: primary fails, next provider answers', async () => {
  const bad = await mockServer(() => ({ status: 503, json: { error: { message: 'overloaded' } } }));
  const good = await mockServer(() => openaiReply({ content: 'from ollama' }));
  try {
    const io = fakeIO();
    const cfg = config({ provider: 'custom', models: { custom: 'm' }, baseURLs: { custom: bad.url, ollama: good.url }, fallback: ['openai', 'ollama:llama3'] });
    const s = new Session({ config: cfg, root: tempProject({}), io, env: {} });
    const out = await s.run('hi');
    assert.equal(out, 'from ollama');
    assert.equal(bad.requests.length, 2, 'one retry on 503');
    assert.equal(good.requests[0].body.model, 'llama3');
    assert.ok(io.log.some((l) => /skip openai: no API key/.test(l)));
    assert.ok(io.log.some((l) => /answered by fallback ollama/.test(l)));
  } finally { await bad.close(); await good.close(); }
});

test('a failed request leaves the history valid', async () => {
  const bad = await mockServer(() => ({ status: 400, json: { error: { message: 'bad model' } } }));
  try {
    const s = new Session({ config: config({ provider: 'custom', models: { custom: 'm' }, baseURLs: { custom: bad.url } }), root: tempProject({}), io: fakeIO(), env: {} });
    await assert.rejects(s.run('hi'), /error 400: bad model/);
    assert.equal(s.messages.length, 0);
    assert.equal(bad.requests.length, 1, '4xx is not retried');
  } finally { await bad.close(); }
});

test('declined command is reported to the model', async () => {
  const server = await mockServer((req, body, n) => n === 1
    ? openaiReply({ content: '', tool_calls: [{ id: 'c9', type: 'function', function: { name: 'run_command', arguments: '{"command":"rm -rf /"}' } }] }, 'tool_calls')
    : openaiReply({ content: 'ok, not running it' }));
  try {
    const io = fakeIO([{ ok: false, note: 'never do that' }]);
    const s = new Session({ config: config({ provider: 'custom', models: { custom: 'm' }, baseURLs: { custom: server.url } }), root: tempProject({}), io, env: {} });
    await s.run('clean up');
    const tool = server.requests[1].body.messages.find((m) => m.role === 'tool');
    assert.match(tool.content, /\[error\] The user declined to run this command\. Their note: never do that/);
  } finally { await server.close(); }
});

test('provider helpers', () => {
  assert.ok(supportsEffort('claude-opus-5-5'));
  assert.ok(supportsEffort('claude-sonnet-4-6'));
  assert.ok(supportsEffort('claude-opus-4-5'));
  assert.ok(supportsEffort('claude-fable-5-2'));
  assert.ok(!supportsEffort('claude-haiku-4-5'));
  assert.ok(!supportsEffort('claude-sonnet-4-5'));
  const c = [{ type: 'thinking' }, { type: 'text', text: 'a' }, { type: 'tool_use' }, { type: 'fallback' }, { type: 'thinking' }, { type: 'tool_use', id: 'x' }];
  assert.deepEqual(sanitizeAnthropicContent(c).map((b) => b.type), ['text', 'fallback', 'thinking', 'tool_use']);
  assert.deepEqual(parseTarget('ollama:qwen2.5-coder:7b', config()), { provider: 'ollama', model: 'qwen2.5-coder:7b' });
  assert.throws(() => parseTarget('nope', config()), /unknown provider/);
});

test('config is saved owner-only and round-trips', () => {
  const env = { PQ_CONFIG_DIR: tempProject({}) };
  const c = config({ keys: { openai: 'sk-x' }, fallback: ['ollama'] });
  saveConfig(c, env);
  assert.deepEqual(loadConfig(env).fallback, ['ollama']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(configPath(env)).mode & 0o777, 0o600);
});

test('slash commands change and save the config', async () => {
  const io = fakeIO();
  const s = new Session({ config: config(), root: tempProject({}), io, env: {} });
  const printed = [];
  const term = { style: new Proxy({}, { get: () => (x) => String(x) }), print: (t) => printed.push(t), status: () => {}, interactive: false };
  let saves = 0;
  const ctx = { session: s, term, save: () => saves++ };
  await handleSlash('/model ollama:llama3.1', ctx);
  assert.equal(s.config.provider, 'ollama');
  assert.equal(s.config.models.ollama, 'llama3.1');
  await handleSlash('/fallback anthropic openai:gpt-5-mini', ctx);
  assert.deepEqual(s.config.fallback, ['anthropic', 'openai:gpt-5-mini']);
  await handleSlash('/fallback bogus', ctx);
  assert.deepEqual(s.config.fallback, ['anthropic', 'openai:gpt-5-mini'], 'invalid spec rejected');
  await handleSlash('/auto on', ctx);
  assert.equal(s.config.auto, true);
  await handleSlash('/key openai sk-123456789012', ctx);
  assert.equal(s.config.keys.openai, 'sk-123456789012');
  assert.ok(printed.some((p) => p.includes('sk-123…9012')), 'key is masked when echoed');
  assert.ok(!printed.some((p) => p.includes('sk-123456789012')));
  await handleSlash('/effort turbo', ctx);
  assert.equal(s.config.effort, 'high');
  s.messages.push({ role: 'user', content: 'x' });
  await handleSlash('/clear', ctx);
  assert.equal(s.messages.length, 0);
  assert.equal(await handleSlash('/exit', ctx), 'exit');
  assert.equal(saves, 4, 'only valid changes are saved');
});

test('CLI one-shot mode end to end (no terminal: edits are declined)', async () => {
  const server = await mockServer((req, body, n) => n === 1
    ? openaiReply({ content: '', tool_calls: [{ id: 'w1', type: 'function', function: { name: 'write_file', arguments: '{"path":"x.txt","content":"x"}' } }] }, 'tool_calls')
    : openaiReply({ content: 'could not write' }));
  try {
    const root = tempProject({});
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [path.join(here, '..', 'bin', 'pq.mjs'), '--provider', 'custom', '--model', 'm', '--cwd', root, '-p', 'make x.txt'], {
      env: { ...process.env, PQ_CONFIG_DIR: tempProject({}), PQ_CUSTOM_BASE_URL: server.url, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const code = await new Promise((r) => child.on('close', r));
    assert.equal(code, 0, out);
    assert.match(out, /declined \(no terminal to ask\)/);
    assert.match(out, /could not write/);
    assert.ok(!fs.existsSync(path.join(root, 'x.txt')));
  } finally { await server.close(); }
});

test('CLI flags', () => {
  const bin = path.join(here, '..', 'bin', 'pq.mjs');
  const v = spawnSync(process.execPath, [bin, '--version'], { encoding: 'utf8' });
  assert.match(v.stdout, /^pq \d+\.\d+\.\d+/);
  const bad = spawnSync(process.execPath, [bin, '--nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});
