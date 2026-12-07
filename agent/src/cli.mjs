// Interactive terminal front end for the agent.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import pkg from '../package.json' with { type: 'json' };
import { Session } from './agent.mjs';
import {
  PROVIDERS, loadConfig, saveConfig, configPath, resolveKey, resolveModel, resolveBaseURL,
  providerProblem, parseTarget, maskKey,
} from './config.mjs';

export const VERSION = pkg.version;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

const HELP = `Commands:
  /model [name | provider:name]   show models, or set the model (and provider)
  /providers [name]               list providers and their status, or switch provider
  /key <provider> [key | --clear] save an API key in ${'~/.pq/config.json'} (env vars take precedence)
  /baseurl <provider> <url>       set the base URL (custom, ollama, proxies)
  /fallback [p[:model] ... | off] providers to try, in order, when the active one fails
  /auto [on | off]                apply file edits without asking (shell commands always ask)
  /effort [low|medium|high|xhigh|max]  Anthropic effort level
  /clear                          start a new conversation
  /help                           this help
  /exit                           quit

Keys: Ctrl+C interrupts a running request; Ctrl+C twice (or Ctrl+D) at the prompt quits.
Approvals: y = yes, n = no, a = yes and turn on /auto (files only), any other text = no, and tell the model why.`;

const USAGE = `pq ${VERSION}: terminal AI coding agent

Usage:
  pq [options]                 interactive session in the current folder
  pq [options] -p "<request>"  run one request and exit

Options:
  -p, --print <text>     one-shot request
  --provider <name>      ${Object.keys(PROVIDERS).join(' | ')}
  --model <name>         model for the provider
  --cwd <dir>            project folder (default: current folder)
  --auto                 apply file edits without asking (commands still ask)
  -v, --version          print the version
  -h, --help             this help

Environment: ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY,
NVIDIA_API_KEY, OLLAMA_HOST, PQ_CUSTOM_BASE_URL, PQ_CUSTOM_API_KEY, PQ_CONFIG_DIR.`;

export function parseArgs(argv) {
  const opts = { auto: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '-p' || a === '--print') opts.print = next();
    else if (a === '--provider') opts.provider = next();
    else if (a === '--model') opts.model = next();
    else if (a === '--cwd') opts.cwd = next();
    else if (a === '--auto') opts.auto = true;
    else if (a === '-v' || a === '--version') opts.version = true;
    else if (a === '-h' || a === '--help') opts.help = true;
    else throw new Error(`unknown option ${a} (see pq --help)`);
  }
  return opts;
}

// ------------------------------------------------------------------ terminal helpers

function makeStyle(enabled) {
  const w = (code) => (s) => (enabled ? `\x1b[${code}m${s}\x1b[0m` : String(s));
  return { dim: w('2'), bold: w('1'), green: w('32'), red: w('31'), yellow: w('33'), cyan: w('36'), accent: w('38;5;155') };
}

class Terminal {
  constructor({ input = process.stdin, output = process.stdout } = {}) {
    this.output = output;
    this.interactive = Boolean(input.isTTY && output.isTTY);
    this.style = makeStyle(Boolean(output.isTTY) && !process.env.NO_COLOR);
    this.rl = readline.createInterface({ input, output, terminal: this.interactive, historySize: 200 });
    this.muted = false;
    const write = this.rl._writeToOutput?.bind(this.rl);
    if (write) this.rl._writeToOutput = (s) => { if (!this.muted) write(s); else if (s.includes('\n')) write('\n'); };
    this.spinner = null;
    this.questionAbort = null;
  }

  print(text = '') { this.clearStatus(); this.output.write(`${text}\n`); }

  status(text) {
    this.clearStatus();
    if (!text || !this.interactive) return;
    const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    let i = 0;
    const draw = () => this.output.write(`\r${this.style.dim(`${frames[i++ % frames.length]} ${text}`)}\x1b[K`);
    draw();
    this.spinner = setInterval(draw, 90);
  }

  clearStatus() {
    if (!this.spinner) return;
    clearInterval(this.spinner);
    this.spinner = null;
    this.output.write('\r\x1b[K');
  }

  async ask(question, { hidden = false } = {}) {
    this.clearStatus();
    this.questionAbort = new AbortController();
    try {
      if (hidden) { this.output.write(question); this.muted = true; }
      const answer = await this.rl.question(hidden ? '' : question, { signal: this.questionAbort.signal });
      return answer;
    } finally {
      this.muted = false;
      this.questionAbort = null;
    }
  }

  close() { this.clearStatus(); this.rl.close(); }
}

// ------------------------------------------------------------------ slash commands

export async function handleSlash(line, { session, term, save }) {
  const [cmd, ...args] = line.trim().split(/\s+/);
  const config = session.config;
  const s = term.style;
  const out = (t) => term.print(t);

  switch (cmd) {
    case '/help': case '/?': out(HELP); return true;
    case '/exit': case '/quit': return 'exit';

    case '/clear':
      session.clear();
      out('Conversation cleared.');
      return true;

    case '/auto': {
      const v = args[0]?.toLowerCase();
      if (v === 'on' || v === 'off') { config.auto = v === 'on'; save(); }
      else if (v) { out('usage: /auto on | off'); return true; }
      out(`auto mode: ${config.auto ? s.yellow('on') + ' (file edits are applied without asking; shell commands still ask)' : 'off (every file edit shows a diff and asks)'}`);
      return true;
    }

    case '/effort': {
      const v = args[0]?.toLowerCase();
      if (v) {
        if (!EFFORTS.includes(v)) { out(`usage: /effort ${EFFORTS.join(' | ')}`); return true; }
        config.effort = v; save(); session.resetAdapters();
      }
      out(`effort: ${config.effort} (Anthropic models that support it)`);
      return true;
    }

    case '/providers': {
      if (args[0]) {
        const name = args[0].toLowerCase();
        if (!PROVIDERS[name]) { out(`unknown provider "${name}"`); return true; }
        config.provider = name; save();
        const problem = providerProblem(name, config, session.env);
        out(`provider: ${name} (${resolveModel(name, config) || 'no model'})${problem ? s.yellow(`  — ${problem}`) : ''}`);
        return true;
      }
      for (const [name, p] of Object.entries(PROVIDERS)) {
        const problem = providerProblem(name, config, session.env);
        const key = resolveKey(name, config, session.env);
        const mark = name === config.provider ? s.accent('▸') : ' ';
        const st = problem ? s.yellow(problem)
          : name === 'anthropic' && !key ? s.yellow('no key set; uses an `ant auth login` profile if there is one')
          : s.green(`ready${key ? ` (key from ${key.source})` : p.noKey ? ' (no key needed)' : ''}`);
        out(`${mark} ${name.padEnd(11)} ${(resolveModel(name, config) || '-').padEnd(30)} ${st}`);
      }
      out(s.dim('Switch with /providers <name>. Fallback chain: ' + (config.fallback.length ? config.fallback.join(' → ') : 'none')));
      return true;
    }

    case '/model': {
      if (args[0]) {
        const spec = args.join(' ');
        if (spec.includes(':') && PROVIDERS[spec.slice(0, spec.indexOf(':')).toLowerCase()]) {
          const t = parseTarget(spec, config);
          config.provider = t.provider;
          config.models[t.provider] = t.model;
        } else {
          config.models[config.provider] = spec;
        }
        save();
        out(`model: ${config.provider}:${resolveModel(config.provider, config)}`);
        return true;
      }
      out(`model: ${config.provider}:${resolveModel(config.provider, config) || '(none)'}`);
      const problem = providerProblem(config.provider, config, session.env);
      if (problem && !PROVIDERS[config.provider].optionalKey) { out(s.yellow(problem)); return true; }
      try {
        term.status('fetching model list…');
        const ids = await session.adapter(config.provider).listModels();
        term.status(null);
        if (!ids.length) out('(the provider returned no models)');
        else {
          const shown = ids.slice(0, 60);
          out(shown.map((id) => `  ${id}`).join('\n'));
          if (ids.length > shown.length) out(s.dim(`  … and ${ids.length - shown.length} more`));
        }
        out(s.dim('Set with /model <name>.'));
      } catch (err) {
        term.status(null);
        out(s.yellow(`could not list models: ${err.message}`));
      }
      return true;
    }

    case '/key': {
      const name = args[0]?.toLowerCase();
      if (!name || !PROVIDERS[name]) { out(`usage: /key <${Object.keys(PROVIDERS).join('|')}> [key | --clear]`); return true; }
      if (PROVIDERS[name].noKey) { out(`${name} needs no API key.`); return true; }
      if (args[1] === '--clear') {
        delete config.keys[name]; save(); session.resetAdapters();
        out(`removed the saved ${name} key.`);
        return true;
      }
      let key = args[1];
      if (!key) {
        if (!term.interactive) { out('usage: /key <provider> <key>'); return true; }
        if (PROVIDERS[name].keyUrl) out(s.dim(`Get a key at ${PROVIDERS[name].keyUrl}`));
        key = (await term.ask(`${PROVIDERS[name].label} API key (hidden): `, { hidden: true })).trim();
      }
      if (!key) { out('no key entered; nothing changed.'); return true; }
      config.keys[name] = key; save(); session.resetAdapters();
      out(`saved ${name} key ${maskKey(key)} to ${configPath(session.env)} (readable only by you). It is stored unencrypted; environment variables are safer on shared machines.`);
      const env = PROVIDERS[name].env.find((e) => session.env[e]);
      if (env) out(s.yellow(`note: $${env} is set and takes precedence over the saved key.`));
      return true;
    }

    case '/baseurl': {
      const name = args[0]?.toLowerCase();
      if (!name || !PROVIDERS[name] || !args[1]) { out('usage: /baseurl <provider> <url | --clear>'); return true; }
      if (args[1] === '--clear') delete config.baseURLs[name];
      else {
        try { const u = new URL(args[1]); if (!/^https?:$/.test(u.protocol)) throw new Error(); } catch { out('the URL must start with http:// or https://'); return true; }
        config.baseURLs[name] = args[1].replace(/\/+$/, '');
      }
      save(); session.resetAdapters();
      out(`${name} base URL: ${resolveBaseURL(name, config, session.env) || '(none)'}`);
      return true;
    }

    case '/fallback': {
      if (args[0] === 'off' || args[0] === 'none') { config.fallback = []; save(); }
      else if (args.length) {
        const specs = args.join(' ').split(/[\s,]+/).filter(Boolean);
        try { for (const spec of specs) parseTarget(spec, config); } catch (err) { out(err.message); return true; }
        config.fallback = specs; save();
      }
      out(`fallback: ${config.fallback.length ? config.fallback.join(' → ') : 'none'}${s.dim('  (used when the active provider errors, is rate-limited or unreachable)')}`);
      return true;
    }

    default:
      out(`unknown command ${cmd}; /help lists the commands`);
      return true;
  }
}

// ------------------------------------------------------------------ main

function makeIO(term, config) {
  const s = term.style;
  return {
    print: (t) => term.print(t.startsWith('●') ? s.cyan(t) : t.startsWith('note:') || t.startsWith('skip') ? s.dim(t) : t),
    assistant: (t) => term.print(`\n${t}\n`),
    status: (t) => term.status(t),
    async confirm(question, { kind }) {
      if (!term.interactive) {
        term.print(s.yellow(`declined (no terminal to ask): ${question}`));
        return { ok: false, note: 'pq is running without an interactive terminal, so it cannot ask the user for approval.' };
      }
      const choices = kind === 'file' ? '[y/n/a]' : '[y/n]';
      for (;;) {
        let answer;
        try { answer = (await term.ask(`${s.yellow('?')} ${question} ${s.dim(choices)} `)).trim(); }
        catch { return { ok: false, note: 'interrupted' }; }
        const a = answer.toLowerCase();
        if (a === 'y' || a === 'yes') return { ok: true };
        if (a === 'n' || a === 'no' || a === '') return { ok: false };
        if (a === 'a' && kind === 'file') {
          config.auto = true;
          term.print(s.yellow('auto mode on for file edits (/auto off to undo; not saved)'));
          return { ok: true };
        }
        return { ok: false, note: answer };
      }
    },
  };
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try { opts = parseArgs(argv); } catch (err) { process.stderr.write(`pq: ${err.message}\n`); return 2; }
  if (opts.version) { process.stdout.write(`pq ${VERSION}\n`); return 0; }
  if (opts.help) { process.stdout.write(`${USAGE}\n`); return 0; }

  const root = path.resolve(opts.cwd || process.cwd());
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) { process.stderr.write(`pq: not a folder: ${root}\n`); return 2; }

  const config = loadConfig();
  // Command-line overrides apply to this run only.
  const saved = structuredClone(config);
  if (opts.provider) {
    if (!PROVIDERS[opts.provider]) { process.stderr.write(`pq: unknown provider ${opts.provider}\n`); return 2; }
    config.provider = opts.provider;
  }
  if (opts.model) config.models = { ...config.models, [config.provider]: opts.model };
  if (opts.auto) config.auto = true;
  const save = () => {
    // Persist what the user changed with slash commands, not the one-off CLI flags.
    for (const k of ['provider', 'models', 'keys', 'baseURLs', 'fallback', 'auto', 'effort']) saved[k] = structuredClone(config[k]);
    saveConfig(saved);
  };

  const term = new Terminal();
  let closing = false;
  const s = term.style;
  const io = makeIO(term, config);
  const session = new Session({ config, root, io, color: s.dim('x') !== 'x' });

  let running = null; // AbortController of the request in flight
  let lastSigint = 0;
  term.rl.on('SIGINT', () => {
    if (term.questionAbort) { term.questionAbort.abort(); return; }
    if (running) { running.abort(); term.print(s.dim('\n(interrupting…)')); return; }
    const now = Date.now();
    if (now - lastSigint < 1500) { closing = true; term.close(); process.exit(130); }
    lastSigint = now;
    term.print(s.dim('\n(press Ctrl+C again to quit)'));
  });

  const runRequest = async (text) => {
    running = new AbortController();
    try {
      await session.run(text, { signal: running.signal });
    } catch (err) {
      if (running.signal.aborted || err.name === 'AbortError') term.print(s.dim('interrupted.'));
      else term.print(s.red(`error: ${err.message}`));
      return false;
    } finally {
      running = null;
    }
    return true;
  };

  if (opts.print !== undefined) {
    const ok = await runRequest(opts.print);
    closing = true;
    term.close();
    return ok ? 0 : 1;
  }

  if (term.interactive) term.rl.on('close', () => { if (!closing) { term.print(); process.exit(0); } }); // Ctrl+D
  const problem = providerProblem(config.provider, config, session.env);
  term.print(`${s.accent(s.bold('pq'))} ${s.dim(VERSION)}  ${s.dim('·')}  ${config.provider}:${resolveModel(config.provider, config)}  ${s.dim('·')}  ${root}`);
  term.print(s.dim(`/help for commands · file edits ${config.auto ? 'auto-applied' : 'shown as diffs'} · every shell command asks first`));
  if (problem) term.print(s.yellow(`${config.provider}: ${problem}`));
  if (config.provider === 'anthropic' && !resolveKey('anthropic', config, session.env)) {
    term.print(s.dim('anthropic: no ANTHROPIC_API_KEY or saved key; an `ant auth login` profile will be used if there is one.'));
  }

  const handleLine = async (line) => {
    const text = line.trim();
    if (!text) return undefined;
    if (text.startsWith('/')) {
      try { return await handleSlash(text, { session, term, save }); }
      catch (err) { term.print(s.red(`error: ${err.message}`)); return undefined; }
    }
    await runRequest(text);
    if (session.usage.input + session.usage.output > 0) {
      term.print(s.dim(`tokens this session: ${session.usage.input.toLocaleString()} in · ${session.usage.output.toLocaleString()} out`));
    }
    return undefined;
  };

  if (term.interactive) {
    for (;;) {
      let line;
      try { line = await term.ask(`\n${s.accent('›')} `); }
      catch (err) {
        if (err.name === 'AbortError') continue; // Ctrl+C at the prompt
        break;
      }
      if ((await handleLine(line)) === 'exit') break;
    }
  } else {
    // Piped input: read every line (rl.question would drop lines that arrive early).
    for await (const line of term.rl) {
      if ((await handleLine(line)) === 'exit') break;
    }
  }
  closing = true;
  term.close();
  return 0;
}
