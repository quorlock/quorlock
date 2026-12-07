// Provider registry and the user config file (~/.pq/config.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * kind "anthropic" goes through the official Anthropic SDK.
 * kind "openai" is any server that speaks the OpenAI Chat Completions API.
 * Default models are starting points only: `/model` lists what the provider serves.
 */
export const PROVIDERS = {
  anthropic: { label: 'Anthropic', kind: 'anthropic', env: ['ANTHROPIC_API_KEY'], model: 'claude-opus-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', optionalKey: true /* the SDK also reads an `ant auth login` profile */ },
  openai: { label: 'OpenAI', kind: 'openai', baseURL: 'https://api.openai.com/v1', env: ['OPENAI_API_KEY'], model: 'gpt-5', keyUrl: 'https://platform.openai.com/api-keys' },
  gemini: { label: 'Google Gemini', kind: 'openai', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai', env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], model: 'gemini-2.5-pro', keyUrl: 'https://aistudio.google.com/apikey' },
  openrouter: { label: 'OpenRouter', kind: 'openai', baseURL: 'https://openrouter.ai/api/v1', env: ['OPENROUTER_API_KEY'], model: 'openrouter/auto', keyUrl: 'https://openrouter.ai/keys' },
  nvidia: { label: 'NVIDIA NIM', kind: 'openai', baseURL: 'https://integrate.api.nvidia.com/v1', env: ['NVIDIA_API_KEY'], model: 'meta/llama-3.3-70b-instruct', keyUrl: 'https://build.nvidia.com' },
  ollama: { label: 'Ollama (local)', kind: 'openai', baseURL: 'http://localhost:11434/v1', env: [], model: 'qwen2.5-coder:7b', noKey: true },
  custom: { label: 'Custom (OpenAI-compatible)', kind: 'openai', baseURL: '', env: ['PQ_CUSTOM_API_KEY'], model: '', optionalKey: true },
};

export const DEFAULT_CONFIG = {
  provider: 'anthropic',
  models: {},          // provider -> model override
  keys: {},            // provider -> API key (prefer environment variables)
  baseURLs: {},        // provider -> base URL override (custom, ollama, proxies)
  fallback: [],        // ["openai", "ollama:qwen2.5-coder:7b", ...] tried in order when the active provider fails
  auto: false,         // true: apply file edits without asking (shell commands still ask)
  effort: 'high',      // Anthropic output_config.effort
};

export function configDir(env = process.env) {
  return env.PQ_CONFIG_DIR || path.join(os.homedir(), '.pq');
}

export function configPath(env = process.env) {
  return path.join(configDir(env), 'config.json');
}

export function loadConfig(env = process.env) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(env), 'utf8'));
    return { ...DEFAULT_CONFIG, ...raw, models: { ...raw.models }, keys: { ...raw.keys }, baseURLs: { ...raw.baseURLs }, fallback: [...(raw.fallback || [])] };
  } catch (err) {
    if (err.code !== 'ENOENT') process.stderr.write(`pq: could not read ${configPath(env)} (${err.message}); using defaults\n`);
    return structuredClone(DEFAULT_CONFIG);
  }
}

/** Writes atomically with owner-only permissions (the file can hold API keys). */
export function saveConfig(config, env = process.env) {
  const dir = configDir(env);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = configPath(env);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* not supported on every filesystem */ }
}

/** Environment variables win over the config file. */
export function resolveKey(provider, config, env = process.env) {
  const p = PROVIDERS[provider];
  if (!p) return undefined;
  for (const name of p.env) if (env[name]) return { key: env[name], source: `$${name}` };
  if (config.keys?.[provider]) return { key: config.keys[provider], source: 'config file' };
  return undefined;
}

export function resolveBaseURL(provider, config, env = process.env) {
  if (config.baseURLs?.[provider]) return config.baseURLs[provider].replace(/\/+$/, '');
  if (provider === 'custom' && env.PQ_CUSTOM_BASE_URL) return env.PQ_CUSTOM_BASE_URL.replace(/\/+$/, '');
  if (provider === 'ollama' && env.OLLAMA_HOST) {
    const host = env.OLLAMA_HOST.startsWith('http') ? env.OLLAMA_HOST : `http://${env.OLLAMA_HOST}`;
    return `${host.replace(/\/+$/, '')}/v1`;
  }
  if (provider === 'anthropic' && env.ANTHROPIC_BASE_URL) return env.ANTHROPIC_BASE_URL.replace(/\/+$/, '');
  return PROVIDERS[provider]?.baseURL;
}

export function resolveModel(provider, config) {
  return config.models?.[provider] || PROVIDERS[provider]?.model || '';
}

/** "openai" or "ollama:qwen2.5-coder:7b" -> {provider, model}. Only the first colon splits. */
export function parseTarget(spec, config) {
  const i = spec.indexOf(':');
  const provider = (i < 0 ? spec : spec.slice(0, i)).trim().toLowerCase();
  if (!PROVIDERS[provider]) throw new Error(`unknown provider "${provider}" (known: ${Object.keys(PROVIDERS).join(', ')})`);
  const model = i < 0 ? resolveModel(provider, config) : spec.slice(i + 1).trim();
  return { provider, model };
}

/** Why a provider cannot be used right now, or null if it can. */
export function providerProblem(provider, config, env = process.env) {
  const p = PROVIDERS[provider];
  if (!p) return 'unknown provider';
  if (!resolveBaseURL(provider, config, env) && p.kind === 'openai') return 'no base URL (set one with /baseurl custom <url> or PQ_CUSTOM_BASE_URL)';
  if (!resolveModel(provider, config)) return 'no model set (use /model)';
  if (!p.noKey && !p.optionalKey && !resolveKey(provider, config, env)) return `no API key (set ${p.env.map((e) => '$' + e).join(' or ')} or use /key ${provider})`;
  return null;
}

export function maskKey(key) {
  if (!key) return '';
  return key.length <= 10 ? '•'.repeat(key.length) : `${key.slice(0, 6)}…${key.slice(-4)}`;
}
