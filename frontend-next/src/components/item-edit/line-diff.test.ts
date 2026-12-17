import { describe, expect, it } from 'vitest';
import { MAX_COMPARED_CHARS, MAX_COMPARED_LINES, lineDiff } from './line-diff';

const show = (disk: string, pending: string) => lineDiff(disk, pending).ops.map((op) => `${{ same: ' ', removed: '-', added: '+' }[op.kind]}${op.text}`);

describe('lineDiff', () => {
  it('keeps common lines and marks the removed and the added ones', () => {
    expect(show('a\nb\nc', 'a\nB\nc')).toEqual([' a', '-b', '+B', ' c']);
    expect(show('a\nb', 'a\nb\nc')).toEqual([' a', ' b', '+c']);
    expect(show('a\nb\nc\nd', 'b\nd')).toEqual(['-a', ' b', '-c', ' d']);
  });
  it('compares an empty side with every line of the other', () => {
    expect(show('', 'x\ny')).toEqual(['+x', '+y']);
    expect(show('x', '')).toEqual(['-x']);
    expect(show('same', 'same')).toEqual([' same']);
  });
  it('finds the longest common run in the middle', () => {
    expect(show('s\n1\n2\n3\ne', 's\n2\n9\n3\ne')).toEqual([' s', '-1', ' 2', '+9', ' 3', ' e']);
  });
  it('does not mark a short text as cut', () => {
    expect(lineDiff('a', 'b').cut).toBe(false);
  });
  it('cuts a side beyond the character cap and says so', () => {
    const long = 'x'.repeat(MAX_COMPARED_CHARS + 50);
    const diff = lineDiff(long, 'y');
    expect(diff.cut).toBe(true);
    expect(diff.ops.find((op) => op.kind === 'removed')?.text).toHaveLength(MAX_COMPARED_CHARS);
  });
  it('cuts a side beyond the line cap and says so', () => {
    const many = Array.from({ length: MAX_COMPARED_LINES + 10 }, (_, i) => `l${i}`).join('\n');
    const diff = lineDiff(many, 'l0');
    expect(diff.cut).toBe(true);
    expect(diff.ops).toHaveLength(MAX_COMPARED_LINES);
  });
});
