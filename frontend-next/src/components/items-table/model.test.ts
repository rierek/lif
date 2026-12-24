import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { buildLines, checkedKeys, lineKey, pickChecked } from './model';

const value = (name: string) => ({ name, color: '', archive: false, short: '', rank: null, emphasis: false, roadmap: true, allowedParents: null });
const workflow = buildWorkflow({
  statuses: [value('review'), value('shipped')],
  types: [],
  priorities: [],
  createDefaults: { status: 'review', type: 'task', priority: 'normal' }
} as never);

const row = (id: string, status: string, over: Partial<Row> = {}) => ({ id, title: id, status, order: '', ...over }) as Row;
const keys = (lines: ReturnType<typeof buildLines>) => lines.map(lineKey);

describe('buildLines', () => {
  it('heads every configured status, empty ones too, then unknown statuses by name', () => {
    const lines = buildLines(workflow, [row('a', 'limbo'), row('b', 'review'), row('c', 'attic')]);
    expect(keys(lines)).toEqual(['section:review', 'b', 'section:shipped', 'section:attic', 'c', 'section:limbo', 'a']);
  });

  it('counts the items of a section', () => {
    const [first] = buildLines(workflow, [row('a', 'review'), row('b', 'review')]);
    expect(first).toMatchObject({ kind: 'section', count: 2 });
  });

  it('keeps the order rows come in within a section', () => {
    expect(keys(buildLines(workflow, [row('b', 'review'), row('a', 'review')])).slice(0, 3)).toEqual(['section:review', 'b', 'a']);
  });

  it('keeps the heading and the count of a folded section and drops its items', () => {
    const lines = buildLines(workflow, [row('a', 'review'), row('b', 'review'), row('c', 'shipped')], ['review']);
    expect(keys(lines)).toEqual(['section:review', 'section:shipped', 'c']);
    expect(lines[0]).toMatchObject({ count: 2, open: false });
    expect(lines[1]).toMatchObject({ count: 1, open: true });
  });
});

describe('checked rows', () => {
  // review: a, b (folded); shipped: c, d.
  const lines = buildLines(workflow, [row('a', 'review'), row('b', 'review'), row('c', 'shipped'), row('d', 'shipped')], ['review']);
  const pick = (checked: string[], change: (shown: Set<string>) => Set<string>) => {
    const shown = checkedKeys(lines, new Set(checked));
    return [...pickChecked(lines, new Set(checked), shown, change(new Set(shown)))].sort();
  };
  const allKeys = () => new Set(keys(lines));

  it('draws a section as checked only while all its items are', () => {
    expect([...checkedKeys(lines, new Set(['a', 'b', 'c']))]).toContain('section:review');
    expect([...checkedKeys(lines, new Set(['a', 'c']))]).not.toContain('section:review');
  });

  it('a section box takes its items, also folded ones, and leaves them again', () => {
    expect(pick([], (shown) => shown.add('section:review'))).toEqual(['a', 'b']);
    expect(pick(['a', 'b', 'c'], (shown) => (shown.delete('section:review'), shown))).toEqual(['c']);
  });

  it('the header box checks every item of the result, also in a folded section, and unchecks all', () => {
    expect(pick(['c'], allKeys)).toEqual(['a', 'b', 'c', 'd']);
    expect(pick(['a', 'b', 'c', 'd'], () => new Set(['a', 'b']))).toEqual([]);
  });

  it('a range that only crosses a heading picks no group', () => {
    expect(pick([], () => new Set(['section:shipped', 'c']))).toEqual(['c']);
  });

  it('unchecking one item of a full section keeps the others', () => {
    expect(pick(['c', 'd'], (shown) => (shown.delete('c'), shown))).toEqual(['d']);
  });

  it('an emptied set clears everything, folded items too', () => {
    expect(pick(['a', 'b', 'c'], () => new Set())).toEqual([]);
  });
});
