// Model adapters. The conversation is kept in one neutral format so `/fallback`
// can switch providers mid-conversation:
//   {role: 'user', content: string}
//   {role: 'assistant', text, toolCalls: [{id, name, args}], native?: {provider, content}}
//   {role: 'tool', results: [{id, name, content, isError}]}
// Every adapter returns {text, toolCalls, stop, native, model, usage, notes}
// where stop is 'end' | 'tool' | 'max_tokens' | 'refusal' | 'other'.
import Anthropic from '@anthropic-ai/sdk';
import { PROVIDERS, resolveKey, resolveBaseURL } from './config.mjs';

export class ProviderError extends Error {
  constructor(message, { status, retryable = false, provider } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.provider = provider;
  }
}

const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_TOKENS = 16000;

// ------------------------------------------------------------------ Anthropic

// Models that accept the server-side refusal fallback ("fallbacks": "default").
const SERVER_FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

/** output_config.effort exists on Opus 4.5+, the 4.6+ Sonnets, all 5.x models, Fable and Mythos. */
export function supportsEffort(model) {
  if (/claude-(fable|mythos)/.test(model)) return true;
  const m = /claude-(opus|sonnet|haiku)-(\d+)(?:-(\d+))?/.exec(model);
  if (!m) return false;
  const v = Number(m[2]) + (m[3] && m[3].length <= 2 ? Number(m[3]) / 10 : 0);
  return m[1] === 'opus' ? v >= 4.5 : v >= 4.6;
}

/**
 * After a mid-output refusal fallback, blocks before the last `fallback` block are echoed
 * back as text only, and the `fallback` block stays where it was.
 */
export function sanitizeAnthropicContent(content) {
  const last = content.map((b) => b.type).lastIndexOf('fallback');
  if (last < 0) return content;
  return content.filter((b, i) => i >= last || b.type === 'text');
}

function toAnthropicMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.content });
    else if (m.role === 'assistant') {
      if (m.native?.provider === 'anthropic') {
        // Passed back unchanged (thinking blocks included); the API ignores what a model cannot read.
        out.push({ role: 'assistant', content: m.native.content });
      } else {
        const content = [];
        if (m.text) content.push({ type: 'text', text: m.text });
        for (const c of m.toolCalls) content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.args });
        if (!content.length) content.push({ type: 'text', text: '(no reply)' });
        out.push({ role: 'assistant', content });
      }
    } else if (m.role === 'tool') {
      // All results of one turn go in a single user message.
      out.push({
        role: 'user',
        content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })),
      });
    }
  }
  return out;
}

export function createAnthropic({ apiKey, baseURL, effort = 'high' } = {}) {
  const client = new Anthropic({
    ...(apiKey ? { apiKey } : {}),
    ...(baseURL ? { baseURL } : {}),
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 2,
  });

  return {
    async complete({ system, messages, tools, model, signal }) {
      const useFallback = SERVER_FALLBACK_MODELS.has(model);
      const params = {
        model,
        max_tokens: MAX_TOKENS,
        system,
        messages: toAnthropicMessages(messages),
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
        tool_choice: { type: 'auto' },
        ...(supportsEffort(model) ? { output_config: { effort } } : {}),
        ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
      };
      let res;
      try {
        res = await client.beta.messages.create(params, { signal });
      } catch (err) {
        if (err instanceof Anthropic.APIUserAbortError) throw err;
        if (err instanceof Anthropic.AuthenticationError) throw new ProviderError(`Anthropic rejected the credentials (401). Set ANTHROPIC_API_KEY, run \`ant auth login\`, or use /key anthropic.`, { status: 401, provider: 'anthropic' });
        if (err instanceof Anthropic.RateLimitError) throw new ProviderError('Anthropic rate limit (429) after retries', { status: 429, retryable: true, provider: 'anthropic' });
        if (err instanceof Anthropic.APIConnectionError) throw new ProviderError(`cannot reach Anthropic: ${err.message}`, { retryable: true, provider: 'anthropic' });
        if (err instanceof Anthropic.APIError) throw new ProviderError(`Anthropic API error ${err.status ?? ''}: ${err.message}`, { status: err.status, retryable: (err.status ?? 500) >= 500, provider: 'anthropic' });
        if (/credential|api key|apiKey|authToken/i.test(err.message)) throw new ProviderError(`no Anthropic credentials: set ANTHROPIC_API_KEY, run \`ant auth login\`, or use /key anthropic`, { provider: 'anthropic' });
        throw err;
      }

      const content = sanitizeAnthropicContent(res.content);
      const notes = [];
      for (const b of res.content) if (b.type === 'fallback') notes.push(`${b.from?.model} declined; ${b.to?.model} continued`);
      const text = content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const toolCalls = content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} }));

      let stop = 'other';
      if (res.stop_reason === 'end_turn' || res.stop_reason === 'stop_sequence') stop = 'end';
      else if (res.stop_reason === 'tool_use') stop = 'tool';
      else if (res.stop_reason === 'max_tokens' || res.stop_reason === 'model_context_window_exceeded') stop = 'max_tokens';
      else if (res.stop_reason === 'refusal') {
        stop = 'refusal';
        const d = res.stop_details;
        notes.push(`refused${d?.category ? ` (${d.category})` : ''}${d?.explanation ? `: ${d.explanation}` : ''}`);
      } else if (toolCalls.length) stop = 'tool';

      return {
        text,
        toolCalls,
        stop,
        model: res.model,
        native: { provider: 'anthropic', content },
        usage: { input: res.usage?.input_tokens ?? 0, output: res.usage?.output_tokens ?? 0 },
        notes,
      };
    },

    async listModels() {
      const ids = [];
      for await (const m of client.models.list()) ids.push(m.id);
      return ids;
    },
  };
}

// ------------------------------------------------------------------ OpenAI-compatible

function toOpenAIMessages(system, messages) {
  const out = [{ role: 'system', content: system }];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: m.content });
    else if (m.role === 'assistant') {
      const msg = { role: 'assistant', content: m.text || null };
      if (m.toolCalls.length) {
        msg.tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } }));
      } else if (!m.text) msg.content = '(no reply)';
      out.push(msg);
    } else if (m.role === 'tool') {
      for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: r.isError ? `[error] ${r.content}` : r.content });
    }
  }
  return out;
}

let callSeq = 0;

export function createOpenAICompatible({ provider, apiKey, baseURL, fetchImpl = globalThis.fetch }) {
  const label = PROVIDERS[provider]?.label ?? provider;
  const headers = { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) };

  async function request(path, init, signal) {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      let res;
      try {
        res = await fetchImpl(`${baseURL}${path}`, { ...init, headers, signal: combined });
      } catch (err) {
        if (signal?.aborted) throw err;
        lastErr = new ProviderError(`cannot reach ${label} at ${baseURL}: ${err.cause?.code || err.message}`, { retryable: true, provider });
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      if (res.ok) return res.json();
      const body = await res.text().catch(() => '');
      let detail = body.slice(0, 500);
      try { const j = JSON.parse(body); detail = j.error?.message || j.message || detail; } catch { /* not JSON */ }
      const retryable = res.status === 429 || res.status >= 500;
      lastErr = new ProviderError(`${label} error ${res.status}: ${detail}`, { status: res.status, retryable, provider });
      if (!retryable) throw lastErr;
      const wait = Math.min(Number(res.headers.get('retry-after')) * 1000 || 1500, 10_000);
      await new Promise((r) => setTimeout(r, wait));
    }
    throw lastErr;
  }

  return {
    async complete({ system, messages, tools, model, signal }) {
      const body = {
        model,
        messages: toOpenAIMessages(system, messages),
        tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })),
        tool_choice: 'auto',
      };
      const json = await request('/chat/completions', { method: 'POST', body: JSON.stringify(body) }, signal);
      const choice = json.choices?.[0];
      if (!choice) throw new ProviderError(`${label} returned no choices`, { provider, retryable: true });
      const msg = choice.message ?? {};
      const notes = [];
      const toolCalls = (msg.tool_calls ?? []).map((tc) => {
        let args = {};
        const raw = tc.function?.arguments;
        if (raw && typeof raw === 'object') args = raw;
        else if (raw) {
          try { args = JSON.parse(raw); } catch { args = { __invalid_json: raw }; notes.push(`model sent invalid JSON arguments for ${tc.function?.name}`); }
        }
        return { id: tc.id || `call_${Date.now().toString(36)}_${callSeq++}`, name: tc.function?.name, args };
      });
      const text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((p) => p.text ?? '').join('') : '';
      let stop = 'end';
      if (toolCalls.length) stop = 'tool';
      else if (choice.finish_reason === 'length') stop = 'max_tokens';
      else if (choice.finish_reason === 'content_filter') { stop = 'refusal'; notes.push('blocked by the provider content filter'); }
      return {
        text,
        toolCalls,
        stop,
        model: json.model || model,
        native: undefined,
        usage: { input: json.usage?.prompt_tokens ?? 0, output: json.usage?.completion_tokens ?? 0 },
        notes,
      };
    },

    async listModels() {
      const json = await request('/models', { method: 'GET' });
      const list = json.data ?? json.models ?? [];
      return list.map((m) => m.id ?? m.name).filter(Boolean).sort();
    },
  };
}

// ------------------------------------------------------------------ factory

export function createProvider(provider, config, env = process.env, overrides = {}) {
  const p = PROVIDERS[provider];
  if (!p) throw new ProviderError(`unknown provider "${provider}"`);
  const apiKey = resolveKey(provider, config, env)?.key;
  const baseURL = resolveBaseURL(provider, config, env);
  if (p.kind === 'anthropic') return createAnthropic({ apiKey, baseURL, effort: config.effort, ...overrides });
  if (!baseURL) throw new ProviderError(`${p.label}: no base URL configured`, { provider });
  return createOpenAICompatible({ provider, apiKey, baseURL, ...overrides });
}
