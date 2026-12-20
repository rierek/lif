import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { buildLines, lineKey } from './model';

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
