import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** HTTP server whose responses come from `handler(req, body, n)`; records every request. */
export async function mockServer(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : undefined;
    requests.push({ method: req.method, url: req.url, headers: req.headers, body });
    const out = await handler(req, body, requests.length);
    res.writeHead(out.status ?? 200, { 'content-type': 'application/json', ...(out.headers || {}) });
    res.end(JSON.stringify(out.json ?? {}));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((r) => server.close(r)) };
}

export function tempProject(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-test-'));
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(dir, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

/** IO stub: answers confirmations from a queue and records output. */
export function fakeIO(answers = []) {
  const log = [];
  const asked = [];
  return {
    log,
    asked,
    print: (t) => log.push(t),
    assistant: (t) => log.push(`ASSISTANT: ${t}`),
    status: () => {},
    async confirm(question, opts) {
      asked.push({ question, ...opts });
      const a = answers.length ? answers.shift() : { ok: false };
      return typeof a === 'boolean' ? { ok: a } : a;
    },
  };
}

export const openaiReply = (message, finish = 'stop') => ({ json: { model: 'mock', choices: [{ message: { role: 'assistant', ...message }, finish_reason: finish }], usage: { prompt_tokens: 10, completion_tokens: 5 } } });

export const anthropicReply = (content, stop_reason = 'end_turn', extra = {}) => ({
  json: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason, stop_sequence: null, usage: { input_tokens: 12, output_tokens: 7 }, ...extra },
});
