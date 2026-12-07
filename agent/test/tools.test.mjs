import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { executeTool, resolveInRoot, globToRegExp } from '../src/tools.mjs';
import { formatDiff, diffLines, diffStats } from '../src/diff.mjs';
import { tempProject, fakeIO } from './helpers.mjs';

const ctxFor = (root, answers, auto = false) => {
  const io = fakeIO(answers);
  return { ctx: { root, io, state: { auto }, color: false }, io };
};

test('diff: minimal hunks and stats', () => {
  const a = 'a\nb\nc\nd\ne\nf\ng\nh\n';
  const b = 'a\nb\nc\nD\ne\nf\ng\nh\nnew\n';
  const { text, added, removed } = formatDiff(a, b, { path: 'x.txt', context: 1 });
  assert.equal(added, 2);
  assert.equal(removed, 1);
  assert.match(text, /^--- a\/x\.txt/m);
  assert.match(text, /^-d$/m);
  assert.match(text, /^\+D$/m);
  assert.match(text, /^\+new$/m);
  assert.match(text, /^@@ -3,3 \+3,3 @@$/m);
  assert.deepEqual(diffStats(diffLines('', 'x\ny')), { added: 2, removed: 0 });
  assert.equal(formatDiff('same', 'same').text, '(no changes)');
});

test('paths outside the project are refused', () => {
  const root = tempProject({ 'a.txt': 'x' });
  assert.throws(() => resolveInRoot(root, '../evil'), /outside/);
  assert.throws(() => resolveInRoot(root, path.resolve(root, '..', 'x')), /outside/);
  assert.equal(resolveInRoot(root, 'sub/../a.txt'), path.join(fs.realpathSync(root), 'a.txt'));
});

test('symlink that leaves the project is refused', (t) => {
  const root = tempProject({ 'a.txt': 'x' });
  const outside = tempProject({ 'secret.txt': 's' });
  try { fs.symlinkSync(outside, path.join(root, 'link'), 'junction'); } catch { t.skip('cannot create symlinks here'); return; }
  assert.throws(() => resolveInRoot(root, 'link/secret.txt'), /outside/);
});

test('read_file numbers lines and pages', async () => {
  const root = tempProject({ 'f.txt': 'one\ntwo\nthree\nfour' });
  const { ctx } = ctxFor(root);
  const r = await executeTool(ctx, 'read_file', { path: 'f.txt', offset: 2, limit: 2 });
  assert.equal(r.isError, false);
  assert.match(r.content, /^\s+2\ttwo\n\s+3\tthree/);
  assert.match(r.content, /continue with offset 4/);
  const missing = await executeTool(ctx, 'read_file', { path: 'nope.txt' });
  assert.equal(missing.isError, true);
});

test('list_files skips node_modules and .git', async () => {
  const root = tempProject({ 'src/a.js': '', 'node_modules/x/i.js': '', '.git/HEAD': '', 'README.md': '' });
  const { ctx } = ctxFor(root);
  const r = await executeTool(ctx, 'list_files', {});
  assert.match(r.content, /src\//);
  assert.match(r.content, /README\.md/);
  assert.doesNotMatch(r.content, /node_modules|\.git/);
});

test('search with regex and glob', async () => {
  const root = tempProject({ 'a.sol': 'function agentPay() {}\n', 'b.js': 'agentPay()\n', 'node_modules/c.sol': 'agentPay' });
  const { ctx } = ctxFor(root);
  const r = await executeTool(ctx, 'search', { pattern: 'agentpay', glob: '*.sol', ignore_case: true });
  assert.equal(r.content, 'a.sol:1: function agentPay() {}');
  const bad = await executeTool(ctx, 'search', { pattern: '(' });
  assert.equal(bad.isError, true);
});

test('globToRegExp', () => {
  assert.ok(globToRegExp('**/*.sol').test('src/lib/X.sol'));
  assert.ok(globToRegExp('**/*.sol').test('X.sol'));
  assert.ok(globToRegExp('*.{ts,tsx}').test('web/src/a.tsx'));
  assert.ok(!globToRegExp('src/*.js').test('src/a/b.js'));
});

test('edit_file shows a diff, asks, and writes only when approved', async () => {
  const root = tempProject({ 'f.txt': 'alpha\nbeta\n' });
  const declined = ctxFor(root, [{ ok: false, note: 'use gamma' }]);
  const r1 = await executeTool(declined.ctx, 'edit_file', { path: 'f.txt', old_text: 'beta', new_text: 'delta' });
  assert.equal(r1.isError, true);
  assert.match(r1.content, /declined.*use gamma/);
  assert.equal(fs.readFileSync(path.join(root, 'f.txt'), 'utf8'), 'alpha\nbeta\n');
  assert.ok(declined.io.log.some((l) => /^-beta$/m.test(l) && /^\+delta$/m.test(l)), 'diff was printed');
  assert.equal(declined.io.asked[0].kind, 'file');

  const approved = ctxFor(root, [true]);
  const r2 = await executeTool(approved.ctx, 'edit_file', { path: 'f.txt', old_text: 'beta', new_text: 'gamma' });
  assert.equal(r2.isError, false);
  assert.equal(fs.readFileSync(path.join(root, 'f.txt'), 'utf8'), 'alpha\ngamma\n');
});

test('edit_file requires a unique match', async () => {
  const root = tempProject({ 'f.txt': 'x\nx\n' });
  const { ctx } = ctxFor(root, [true]);
  const r = await executeTool(ctx, 'edit_file', { path: 'f.txt', old_text: 'x', new_text: 'y' });
  assert.match(r.content, /occurs 2 times/);
  const all = await executeTool(ctx, 'edit_file', { path: 'f.txt', old_text: 'x', new_text: '$&y', replace_all: true });
  assert.equal(all.isError, false);
  assert.equal(fs.readFileSync(path.join(root, 'f.txt'), 'utf8'), '$&y\n$&y\n', 'replacement text is literal');
});

test('write_file in auto mode writes without asking; .git is off limits', async () => {
  const root = tempProject({});
  const { ctx, io } = ctxFor(root, [], true);
  const r = await executeTool(ctx, 'write_file', { path: 'new/dir/file.txt', content: 'hi\n' });
  assert.equal(r.isError, false);
  assert.equal(io.asked.length, 0);
  assert.equal(fs.readFileSync(path.join(root, 'new/dir/file.txt'), 'utf8'), 'hi\n');
  const git = await executeTool(ctx, 'write_file', { path: '.git/config', content: 'x' });
  assert.equal(git.isError, true);
});

test('run_command always asks, even in auto mode', async () => {
  const root = tempProject({});
  const { ctx, io } = ctxFor(root, [false], true);
  const r = await executeTool(ctx, 'run_command', { command: 'echo should-not-run' });
  assert.equal(r.isError, true);
  assert.match(r.content, /declined/);
  assert.equal(io.asked[0].kind, 'command');
});

test('run_command returns exit code and output', async () => {
  const root = tempProject({});
  const { ctx } = ctxFor(root, [true, true]);
  const ok = await executeTool(ctx, 'run_command', { command: 'node -e "console.log(40+2)"' });
  assert.equal(ok.isError, false);
  assert.match(ok.content, /exit code 0\n42/);
  const fail = await executeTool(ctx, 'run_command', { command: 'node -e "process.exit(3)"' });
  assert.equal(fail.isError, true);
  assert.match(fail.content, /exit code 3/);
});

test('run_command timeout kills the process', async () => {
  const root = tempProject({});
  const { ctx } = ctxFor(root, [true]);
  const r = await executeTool(ctx, 'run_command', { command: 'node -e "setTimeout(()=>{}, 60000)"', timeout_seconds: 1 });
  assert.equal(r.isError, true);
  assert.match(r.content, /timeout/);
});

test('unknown tool and bad arguments do not throw', async () => {
  const { ctx } = ctxFor(tempProject({}));
  assert.equal((await executeTool(ctx, 'rm_rf', {})).isError, true);
  assert.equal((await executeTool(ctx, 'read_file', null)).isError, true);
});
