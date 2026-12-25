/** The most characters of one side the difference view compares; more is cut and the view says so. */
export const MAX_COMPARED_CHARS = 20_000;
/** The most lines of one side the difference view compares (the table of the comparison grows with their product). */
export const MAX_COMPARED_LINES = 1_000;

export interface LineOp {
  /** `fold`: unchanged lines left out, `text` says how many. */
  kind: 'same' | 'removed' | 'added' | 'fold';
  text: string;
}

/** A longer run of unchanged lines folds to one row, with `KEPT` of them on each side. */
const FOLD_OVER = 6;
const KEPT = 3;

function folded(ops: LineOp[]): LineOp[] {
  const out: LineOp[] = [];
  for (let from = 0; from < ops.length; ) {
    let to = from;
    while (to < ops.length && ops[to].kind === 'same') to++;
    if (to === from) out.push(ops[from++]);
    else {
      const run = ops.slice(from, to);
      const folded = run.length - 2 * KEPT;
      out.push(...(run.length > FOLD_OVER ? [...run.slice(0, KEPT), { kind: 'fold', text: `${folded} unchanged ${folded === 1 ? 'line' : 'lines'}` } as const, ...run.slice(-KEPT)] : run));
      from = to;
    }
  }
  return out;
}

export interface LineDiff {
  ops: LineOp[];
  /** One side was longer than the cap: the lines after it are not compared. */
  cut: boolean;
}

/** The lines of a text within the cap. */
function linesOf(text: string): { lines: string[]; cut: boolean } {
  const capped = text.length > MAX_COMPARED_CHARS ? text.slice(0, MAX_COMPARED_CHARS) : text;
  const all = capped === '' ? [] : capped.split('\n');
  const lines = all.length > MAX_COMPARED_LINES ? all.slice(0, MAX_COMPARED_LINES) : all;
  return { lines, cut: capped.length < text.length || lines.length < all.length };
}

/** A line by line comparison of what is on disk and what the person wants: the lines of the longest common run stay, the rest is removed or added. */
export function lineDiff(disk: string, pending: string): LineDiff {
  const a = linesOf(disk);
  const b = linesOf(pending);
  let start = 0;
  while (start < a.lines.length && start < b.lines.length && a.lines[start] === b.lines[start]) start++;
  let endA = a.lines.length;
  let endB = b.lines.length;
  while (endA > start && endB > start && a.lines[endA - 1] === b.lines[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  // Longest common subsequence of the middle: table[i][j] is its length for the lines from i and j on.
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = a.lines[start + i] === b.lines[start + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const ops: LineOp[] = a.lines.slice(0, start).map((text) => ({ kind: 'same', text }));
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a.lines[start + i] === b.lines[start + j]) {
      ops.push({ kind: 'same', text: a.lines[start + i] });
      i++;
      j++;
    } else if (j >= m || (i < n && table[i + 1][j] >= table[i][j + 1])) {
      ops.push({ kind: 'removed', text: a.lines[start + i++] });
    } else {
      ops.push({ kind: 'added', text: b.lines[start + j++] });
    }
  }
  for (const text of a.lines.slice(endA)) ops.push({ kind: 'same', text });
  return { ops: folded(ops), cut: a.cut || b.cut };
}
