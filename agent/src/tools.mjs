// The tools the model can call, and their implementation.
// Reads stay inside the project folder. Every shell command needs approval.
// File writes show a diff and need approval unless /auto is on.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { formatDiff } from './diff.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'out', 'dist', 'build', 'target', 'cache', '.cache', '.turbo', 'coverage', '__pycache__', '.venv']);
const MAX_OUTPUT = 30_000;
const MAX_READ_CHARS = 100_000;

export const TOOL_DEFS = [
  {
    name: 'list_files',
    description: 'List files and folders under a directory of the project (default: the project root), as an indented tree. Skips .git, node_modules and build output.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory relative to the project root. Default "."' },
        depth: { type: 'integer', description: 'How many levels deep, 1-6. Default 2.' },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    name: 'read_file',
    description: 'Read a text file of the project. Returns lines prefixed with their 1-based line numbers. Use offset/limit for large files.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the project root.' },
        offset: { type: 'integer', description: 'First line to return, 1-based. Default 1.' },
        limit: { type: 'integer', description: 'Maximum number of lines. Default 2000.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'search',
    description: 'Search file contents of the project with a JavaScript regular expression. Returns path:line: text for each match (max 200).',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Regular expression (JavaScript syntax).' },
        path: { type: 'string', description: 'Directory or file to search, relative to the project root. Default "."' },
        glob: { type: 'string', description: 'Only files whose path matches this glob, e.g. "**/*.sol" or "*.{ts,tsx}".' },
        ignore_case: { type: 'boolean', description: 'Case-insensitive match. Default false.' },
      },
      required: ['pattern'],
      additionalProperties: false,
    },
  },
  {
    name: 'write_file',
    description: 'Create a file or replace its entire content. The user sees a diff and must approve it (unless auto mode is on). Prefer edit_file for small changes to existing files.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the project root.' },
        content: { type: 'string', description: 'The complete new file content.' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'edit_file',
    description: 'Replace an exact piece of text in an existing file. old_text must match exactly (including whitespace) and occur exactly once unless replace_all is true. The user sees a diff and must approve it (unless auto mode is on).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the project root.' },
        old_text: { type: 'string', description: 'Exact text to replace.' },
        new_text: { type: 'string', description: 'Replacement text.' },
        replace_all: { type: 'boolean', description: 'Replace every occurrence. Default false.' },
      },
      required: ['path', 'old_text', 'new_text'],
      additionalProperties: false,
    },
  },
  {
    name: 'run_command',
    description: 'Run a shell command in the project root and return its exit code and combined output. The user must approve every command. Do not start servers or other commands that never exit.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The command line to run.' },
        timeout_seconds: { type: 'integer', description: 'Kill the command after this many seconds, 1-600. Default 120.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
];

export class ToolError extends Error {}

/** Resolves a model-supplied path and refuses anything outside the project root (symlinks included). */
export function resolveInRoot(root, p = '.') {
  if (typeof p !== 'string' || p.includes('\0')) throw new ToolError('invalid path');
  const rootReal = fs.realpathSync(root);
  const abs = path.resolve(rootReal, p);
  const inside = (candidate) => {
    const rel = path.relative(rootReal, candidate);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  };
  if (!inside(abs)) throw new ToolError(`path is outside the project folder: ${p}`);
  // Follow symlinks of the deepest existing ancestor.
  let probe = abs;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (!inside(fs.realpathSync(probe))) throw new ToolError(`path leads outside the project folder: ${p}`);
  return abs;
}

const rel = (root, abs) => path.relative(fs.realpathSync(root), abs).split(path.sep).join('/') || '.';

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') { re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += glob[i + 2] === '/' ? 2 : 1; }
      else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else if (ch === '{') {
      const end = glob.indexOf('}', i);
      if (end < 0) { re += '\\{'; continue; }
      re += '(?:' + glob.slice(i + 1, end).split(',').map((s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|') + ')';
      i = end;
    } else re += ch.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  // A glob without a slash matches the file name anywhere.
  return new RegExp(glob.includes('/') ? `^${re}$` : `(?:^|/)${re}$`);
}

function* walk(dir, depth = Infinity) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  entries.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      yield { full, dir: true, name: e.name };
      if (depth > 1) yield* walk(full, depth - 1);
    } else if (e.isFile()) yield { full, dir: false, name: e.name };
  }
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function capOutput(text, max = MAX_OUTPUT) {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  return `${text.slice(0, half)}\n… [${text.length - max} characters omitted] …\n${text.slice(-half)}`;
}

function readText(abs) {
  const buf = fs.readFileSync(abs);
  if (isBinary(buf)) throw new ToolError('file looks binary; not shown');
  return buf.toString('utf8');
}

// ---------------------------------------------------------------- implementations

function listFiles(ctx, { path: p = '.', depth = 2 }) {
  const abs = resolveInRoot(ctx.root, p);
  if (!fs.statSync(abs).isDirectory()) throw new ToolError(`not a directory: ${p}`);
  const d = Math.min(Math.max(Number(depth) || 2, 1), 6);
  const lines = [];
  for (const e of walk(abs, d)) {
    const r = path.relative(abs, e.full).split(path.sep);
    lines.push(`${'  '.repeat(r.length - 1)}${e.name}${e.dir ? '/' : ''}`);
    if (lines.length >= 500) { lines.push('… (truncated at 500 entries; list a subfolder)'); break; }
  }
  return lines.length ? lines.join('\n') : '(empty)';
}

function readFile(ctx, { path: p, offset = 1, limit = 2000 }) {
  const abs = resolveInRoot(ctx.root, p);
  if (!fs.existsSync(abs)) throw new ToolError(`file not found: ${p}`);
  if (fs.statSync(abs).isDirectory()) throw new ToolError(`${p} is a directory; use list_files`);
  const lines = readText(abs).split('\n');
  const start = Math.max(1, Number(offset) || 1);
  const count = Math.max(1, Number(limit) || 2000);
  const slice = lines.slice(start - 1, start - 1 + count);
  let out = slice.map((l, i) => `${String(start + i).padStart(5)}\t${l}`).join('\n');
  if (out.length > MAX_READ_CHARS) out = out.slice(0, MAX_READ_CHARS) + '\n… [truncated; read a smaller range]';
  const end = start - 1 + slice.length;
  if (end < lines.length) out += `\n… (${lines.length} lines in total; continue with offset ${end + 1})`;
  return out || '(empty file)';
}

function search(ctx, { pattern, path: p = '.', glob, ignore_case = false }) {
  let re;
  try { re = new RegExp(pattern, ignore_case ? 'i' : ''); } catch (e) { throw new ToolError(`invalid regular expression: ${e.message}`); }
  const abs = resolveInRoot(ctx.root, p);
  const globRe = glob ? globToRegExp(glob) : null;
  const files = fs.statSync(abs).isDirectory() ? [...walk(abs)].filter((e) => !e.dir).map((e) => e.full) : [abs];
  const hits = [];
  for (const f of files) {
    const r = rel(ctx.root, f);
    if (globRe && !globRe.test(r)) continue;
    let st; try { st = fs.statSync(f); } catch { continue; }
    if (st.size > 2_000_000) continue;
    const buf = fs.readFileSync(f);
    if (isBinary(buf)) continue;
    const lines = buf.toString('utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        hits.push(`${r}:${i + 1}: ${lines[i].length > 300 ? lines[i].slice(0, 300) + '…' : lines[i]}`);
        if (hits.length >= 200) return hits.join('\n') + '\n… (stopped at 200 matches; narrow the search)';
      }
    }
  }
  return hits.length ? hits.join('\n') : 'no matches';
}

async function applyChange(ctx, abs, oldText, newText, verb) {
  const r = rel(ctx.root, abs);
  const diff = formatDiff(oldText, newText, { path: r, color: ctx.color });
  if (diff.added === 0 && diff.removed === 0) return `no change to ${r}`;
  const summary = `${verb} ${r} (+${diff.added} −${diff.removed})`;
  if (ctx.state.auto) {
    ctx.io.print(`${summary}  [auto]`);
  } else {
    ctx.io.print(diff.text);
    const answer = await ctx.io.confirm(`Apply: ${summary}?`, { kind: 'file' });
    if (!answer.ok) return { content: `The user declined this change to ${r}.${answer.note ? ` Their note: ${answer.note}` : ''} Nothing was written.`, isError: true };
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, newText);
  return `${summary}: written`;
}

function refuseGitDir(ctx, abs) {
  const r = rel(ctx.root, abs);
  if (r === '.git' || r.startsWith('.git/')) throw new ToolError('writing inside .git is not allowed');
}

async function writeFile(ctx, { path: p, content }) {
  if (typeof content !== 'string') throw new ToolError('content must be a string');
  const abs = resolveInRoot(ctx.root, p);
  refuseGitDir(ctx, abs);
  const exists = fs.existsSync(abs);
  if (exists && fs.statSync(abs).isDirectory()) throw new ToolError(`${p} is a directory`);
  return applyChange(ctx, abs, exists ? readText(abs) : '', content, exists ? 'Rewrite' : 'Create');
}

async function editFile(ctx, { path: p, old_text, new_text, replace_all = false }) {
  const abs = resolveInRoot(ctx.root, p);
  refuseGitDir(ctx, abs);
  if (!fs.existsSync(abs)) throw new ToolError(`file not found: ${p} (use write_file to create it)`);
  if (!old_text) throw new ToolError('old_text must not be empty');
  const text = readText(abs);
  const count = text.split(old_text).length - 1;
  if (count === 0) throw new ToolError('old_text was not found in the file; read the file again and copy the text exactly');
  if (count > 1 && !replace_all) throw new ToolError(`old_text occurs ${count} times; include more surrounding text or set replace_all`);
  const updated = replace_all ? text.split(old_text).join(new_text) : text.replace(old_text, () => new_text);
  return applyChange(ctx, abs, text, updated, 'Edit');
}

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }
}

async function runCommand(ctx, { command, timeout_seconds = 120 }) {
  if (typeof command !== 'string' || !command.trim()) throw new ToolError('command must be a non-empty string');
  const answer = await ctx.io.confirm(`Run command: ${command}`, { kind: 'command', command });
  if (!answer.ok) return { content: `The user declined to run this command.${answer.note ? ` Their note: ${answer.note}` : ''}`, isError: true };
  const timeout = Math.min(Math.max(Number(timeout_seconds) || 120, 1), 600) * 1000;
  return new Promise((resolve) => {
    const child = spawn(command, { cwd: ctx.root, shell: true, detached: process.platform !== 'win32', env: process.env, windowsHide: true });
    let out = '';
    let timedOut = false;
    const onData = (d) => { out += d.toString('utf8'); if (out.length > 4 * MAX_OUTPUT) out = out.slice(-2 * MAX_OUTPUT); };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeout);
    child.on('error', (err) => { clearTimeout(timer); resolve({ content: `failed to start: ${err.message}`, isError: true }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const status = timedOut ? `killed after ${timeout / 1000}s timeout` : signal ? `killed by ${signal}` : `exit code ${code}`;
      ctx.io.print(`  ↳ ${status}`);
      resolve({ content: `${status}\n${capOutput(out.trimEnd()) || '(no output)'}`, isError: timedOut || code !== 0 });
    });
  });
}

const IMPL = { list_files: listFiles, read_file: readFile, search, write_file: writeFile, edit_file: editFile, run_command: runCommand };

/** Runs one tool call. Always resolves to {content, isError}; never throws. */
export async function executeTool(ctx, name, args) {
  const fn = IMPL[name];
  if (!fn) return { content: `unknown tool: ${name}`, isError: true };
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { content: 'tool arguments must be a JSON object', isError: true };
  try {
    const result = await fn(ctx, args);
    return typeof result === 'string' ? { content: result, isError: false } : result;
  } catch (err) {
    const msg = err instanceof ToolError ? err.message : `${err.code ? err.code + ': ' : ''}${err.message}`;
    return { content: `error: ${msg}`, isError: true };
  }
}

/** One-line description shown before a tool runs. */
export function describeCall(name, args = {}) {
  switch (name) {
    case 'list_files': return `list ${args.path || '.'}`;
    case 'read_file': return `read ${args.path}${args.offset ? `:${args.offset}` : ''}`;
    case 'search': return `search /${args.pattern}/${args.glob ? ` in ${args.glob}` : ''}`;
    case 'write_file': return `write ${args.path}`;
    case 'edit_file': return `edit ${args.path}`;
    case 'run_command': return `$ ${args.command}`;
    default: return name;
  }
}
