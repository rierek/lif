import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { buildLines, compareManual, lineKey } from './model';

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
    const lines = buildLines(workflow, [row('a', 'limbo'), row('b', 'review'), row('c', 'attic')], true);
    expect(keys(lines)).toEqual(['section:review', 'b', 'section:shipped', 'section:attic', 'c', 'section:limbo', 'a']);
  });

  it('counts the items of a section', () => {
    const [first] = buildLines(workflow, [row('a', 'review'), row('b', 'review')], true);
    expect(first).toMatchObject({ kind: 'section', count: 2 });
  });

  it('drops no item and no heading without sections', () => {
    expect(keys(buildLines(workflow, [row('a', 'limbo'), row('b', 'shipped')], false))).toEqual(['b', 'a']);
  });
});

describe('compareManual', () => {
  it('puts items with an order first, ties by title ignoring case, then by ID', () => {
    const items = [row('a8', 'x', { title: 'Same' }), row('a2', 'x', { title: 'same' }), row('z', 'x', { title: 'Zed' }), row('o', 'x', { order: 'a0', title: 'Zzz' })];
    expect(items.sort(compareManual).map((r) => r.id)).toEqual(['o', 'a2', 'a8', 'z']);
  });
});
