// Line diff (LCS) rendered as a unified diff with context. No dependencies.

const MAX_CELLS = 4_000_000; // beyond this, fall back to a coarse whole-block diff

function splitLines(text) {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Returns [{op: ' ' | '-' | '+', line, a, b}] where a/b are 1-based line numbers. */
export function diffLines(oldText, newText) {
  const a = splitLines(oldText);
  const b = splitLines(newText);

  // Trim common prefix/suffix so the LCS table stays small for typical edits.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ op: ' ', line: a[i] });

  if (midA.length * midB.length > MAX_CELLS) {
    for (const line of midA) ops.push({ op: '-', line });
    for (const line of midB) ops.push({ op: '+', line });
  } else {
    const n = midA.length, m = midB.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { ops.push({ op: ' ', line: midA[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ op: '-', line: midA[i] }); i++; }
      else { ops.push({ op: '+', line: midB[j] }); j++; }
    }
    while (i < n) ops.push({ op: '-', line: midA[i++] });
    while (j < m) ops.push({ op: '+', line: midB[j++] });
  }
  for (let i = endA; i < a.length; i++) ops.push({ op: ' ', line: a[i] });

  let la = 0, lb = 0;
  for (const o of ops) {
    if (o.op !== '+') la++;
    if (o.op !== '-') lb++;
    o.a = la; o.b = lb;
  }
  return ops;
}

export function diffStats(ops) {
  let added = 0, removed = 0;
  for (const o of ops) { if (o.op === '+') added++; else if (o.op === '-') removed++; }
  return { added, removed };
}

/** Unified diff text. `color` adds ANSI colours. */
export function formatDiff(oldText, newText, { path = 'file', context = 3, color = false, maxLines = 400 } = {}) {
  const ops = diffLines(oldText, newText);
  const { added, removed } = diffStats(ops);
  const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const out = [c('1', `--- a/${path}`), c('1', `+++ b/${path}`)];
  if (added === 0 && removed === 0) return { text: '(no changes)', added, removed };

  // Group changed regions into hunks with `context` lines around them.
  const changed = ops.map((o, i) => (o.op !== ' ' ? i : -1)).filter((i) => i >= 0);
  const hunks = [];
  for (const idx of changed) {
    const lo = Math.max(0, idx - context), hi = Math.min(ops.length - 1, idx + context);
    const last = hunks[hunks.length - 1];
    if (last && lo <= last.hi + 1) last.hi = Math.max(last.hi, hi);
    else hunks.push({ lo, hi });
  }
  let lines = 0;
  for (const h of hunks) {
    const slice = ops.slice(h.lo, h.hi + 1);
    const first = slice[0];
    const aStart = first.op === '+' ? first.a + 1 : first.a;
    const bStart = first.op === '-' ? first.b + 1 : first.b;
    const aLen = slice.filter((o) => o.op !== '+').length;
    const bLen = slice.filter((o) => o.op !== '-').length;
    out.push(c('36', `@@ -${aLen ? aStart : aStart - 1},${aLen} +${bLen ? bStart : bStart - 1},${bLen} @@`));
    for (const o of slice) {
      if (lines++ >= maxLines) { out.push(c('2', `… diff truncated (${added} added, ${removed} removed in total)`)); return { text: out.join('\n'), added, removed }; }
      const s = `${o.op}${o.line}`;
      out.push(o.op === '+' ? c('32', s) : o.op === '-' ? c('31', s) : s);
    }
  }
  return { text: out.join('\n'), added, removed };
}
