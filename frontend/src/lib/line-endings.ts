/** The text with LF line breaks only, as the editor works with it. */
export const toLf = (text: string) => text.replace(/\r\n?/g, '\n');

/** Beyond this many line pairs between the first and the last changed line, lines are compared by position. */
const MAX_PAIRS = 4_000_000;

/** For each line of `after`, the line of `before` it is unchanged from, or `undefined`: the longest common run of lines. */
function kept(before: readonly string[], after: readonly string[]): (number | undefined)[] {
  const from = new Array<number | undefined>(after.length);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) from[start] = start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) {
    from[after.length - 1 - end] = before.length - 1 - end;
    end++;
  }
  const rows = before.length - start - end;
  const columns = after.length - start - end;
  if (rows === 0 || columns === 0 || rows * columns > MAX_PAIRS) return from;
  // The length of the longest common run from each pair of lines on.
  const length = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
  for (let i = rows - 1; i >= 0; i--)
    for (let j = columns - 1; j >= 0; j--)
      length[i]![j] = before[start + i] === after[start + j] ? length[i + 1]![j + 1]! + 1 : Math.max(length[i + 1]![j]!, length[i]![j + 1]!);
  for (let i = 0, j = 0; i < rows && j < columns; ) {
    if (before[start + i] === after[start + j]) from[start + j++] = start + i++;
    else if (length[i + 1]![j]! >= length[i]![j + 1]!) i++;
    else j++;
  }
  return from;
}

/**
 * `edited` (LF only) with the line endings of `original`: a line the person did not touch keeps its own (CRLF, LF or a lone CR),
 * a new or changed one takes that of the line before it, the first that of the line after it.
 */
export function withEndings(original: string, edited: string): string {
  if (!original.includes('\r')) return edited;
  // Text and ending by turns; the last line has no ending.
  const parts = original.split(/(\r\n|\r|\n)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  const endings = parts.filter((_, i) => i % 2 === 1);
  const after = edited.split('\n');
  const from = kept(lines, after);
  let previous = endings[0] ?? '\n';
  return after
    .map((line, i) => {
      if (i === after.length - 1) return line;
      const own = from[i] === undefined ? undefined : endings[from[i]!];
      previous = own ?? previous;
      return line + previous;
    })
    .join('');
}
