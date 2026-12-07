// The agent loop: ask the model, run the tools it asks for, repeat until it answers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOL_DEFS, executeTool, describeCall } from './tools.mjs';
import { PROVIDERS, parseTarget, providerProblem, resolveModel } from './config.mjs';
import { createProvider, ProviderError } from './providers.mjs';

const MAX_STEPS = 60;
const PROJECT_NOTES = ['PQ.md', 'AGENTS.md', 'CLAUDE.md'];

export function buildSystemPrompt(root) {
  const shell = process.platform === 'win32' ? `cmd.exe (Windows ${os.release()})` : `${process.env.SHELL || '/bin/sh'} (${process.platform})`;
  let prompt = `You are pq, a coding agent working in the user's terminal on the project at ${root}.

You can list, read and search files, edit or create files, and run shell commands, all through the tools provided. Paths are relative to the project root; you cannot touch anything outside it.

How to work:
- Look before you change: read the relevant files and follow the project's existing conventions.
- Prefer edit_file with a small, exact old_text over rewriting whole files.
- The user approves every shell command and (unless auto mode is on) every file change. If they decline, do not retry the same thing; adjust or ask.
- Commands run in ${shell}, non-interactively, with a timeout. Do not start servers or watchers that never exit.
- After changing code, run the project's tests or build when there is a quick way to, and report the real result.
- Never invent file contents, command output or test results. If something failed or you could not check it, say so.
- Keep replies short and concrete. Do not paste whole files back to the user; refer to path:line instead.`;

  for (const name of PROJECT_NOTES) {
    const file = path.join(root, name);
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, 'utf8').slice(0, 20_000);
      prompt += `\n\nProject notes from ${name}:\n${text}`;
      break;
    }
  }
  return prompt;
}

export class Session {
  /**
   * @param {object} opts
   * @param {object} opts.config     loaded config (mutated by slash commands)
   * @param {string} opts.root       project folder
   * @param {object} opts.io         {print, assistant, status, confirm}
   * @param {object} [opts.env]
   * @param {function} [opts.providerFactory] (provider, config, env) => adapter; for tests
   */
  constructor({ config, root, io, env = process.env, providerFactory = createProvider, color = false }) {
    this.config = config;
    this.root = root;
    this.io = io;
    this.env = env;
    this.providerFactory = providerFactory;
    this.color = color;
    this.messages = [];
    this.system = buildSystemPrompt(root);
    this.adapters = new Map();
    this.usage = { input: 0, output: 0 };
  }

  get state() { return this.config; } // tools read ctx.state.auto

  resetAdapters() { this.adapters.clear(); }

  clear() { this.messages = []; this.usage = { input: 0, output: 0 }; }

  adapter(provider) {
    if (!this.adapters.has(provider)) this.adapters.set(provider, this.providerFactory(provider, this.config, this.env));
    return this.adapters.get(provider);
  }

  /** Active provider first, then the /fallback chain, without duplicates. */
  targets() {
    const list = [{ provider: this.config.provider, model: resolveModel(this.config.provider, this.config) }];
    for (const spec of this.config.fallback || []) {
      try {
        const t = parseTarget(spec, this.config);
        if (!list.some((x) => x.provider === t.provider && x.model === t.model)) list.push(t);
      } catch (err) { this.io.print(`skipping fallback "${spec}": ${err.message}`); }
    }
    return list;
  }

  async complete(signal) {
    const targets = this.targets();
    let lastErr;
    for (let i = 0; i < targets.length; i++) {
      const { provider, model } = targets[i];
      const problem = providerProblem(provider, this.config, this.env);
      if (problem) {
        lastErr = new ProviderError(`${PROVIDERS[provider].label}: ${problem}`, { provider });
        if (targets.length > 1) this.io.print(`skip ${provider}: ${problem}`);
        continue;
      }
      try {
        const res = await this.adapter(provider).complete({ system: this.system, messages: this.messages, tools: TOOL_DEFS, model, signal });
        if (i > 0) this.io.print(`(answered by fallback ${provider}:${res.model || model})`);
        return res;
      } catch (err) {
        if (signal?.aborted || err.name === 'AbortError' || err.constructor?.name === 'APIUserAbortError') throw err;
        lastErr = err;
        if (i < targets.length - 1) this.io.print(`${provider}:${model} failed: ${err.message}; trying ${targets[i + 1].provider}`);
      }
    }
    throw lastErr ?? new ProviderError('no provider configured');
  }

  /** Runs one user request to completion. Resolves to the final text. */
  async run(userText, { signal } = {}) {
    this.messages.push({ role: 'user', content: userText });
    let finalText = '';
    for (let step = 0; step < MAX_STEPS; step++) {
      this.io.status?.('thinking…');
      let res;
      try {
        res = await this.complete(signal);
      } catch (err) {
        // Keep the history valid: drop the unanswered user message so the next request is well-formed.
        if (this.messages[this.messages.length - 1]?.role === 'user') this.messages.pop();
        throw err;
      } finally {
        this.io.status?.(null);
      }
      this.usage.input += res.usage.input;
      this.usage.output += res.usage.output;
      for (const n of res.notes) this.io.print(`note: ${n}`);

      this.messages.push({ role: 'assistant', text: res.text, toolCalls: res.toolCalls, native: res.native });
      if (res.text) { this.io.assistant(res.text); finalText = res.text; }

      if (!res.toolCalls.length) {
        if (res.stop === 'max_tokens') this.io.print('note: the reply was cut off at the output limit; ask it to continue.');
        if (res.stop === 'refusal') this.io.print('note: the model declined this request.');
        return finalText;
      }

      const results = [];
      for (const call of res.toolCalls) {
        if (signal?.aborted) {
          results.push({ id: call.id, name: call.name, content: 'Not run: the user interrupted.', isError: true });
          continue;
        }
        if (res.stop === 'max_tokens' || call.args?.__invalid_json !== undefined) {
          results.push({ id: call.id, name: call.name, content: 'Not run: the tool arguments were cut off or invalid JSON. Try again with a smaller change.', isError: true });
          continue;
        }
        this.io.print(`● ${describeCall(call.name, call.args)}`);
        const ctx = { root: this.root, io: this.io, state: this.config, color: this.color };
        const r = await executeTool(ctx, call.name, call.args);
        results.push({ id: call.id, name: call.name, content: r.content, isError: r.isError });
      }
      this.messages.push({ role: 'tool', results });
      if (signal?.aborted) {
        const e = new Error('interrupted'); e.name = 'AbortError'; throw e;
      }
    }
    this.io.print(`note: stopped after ${MAX_STEPS} steps; send another message to continue.`);
    return finalText;
  }
}
