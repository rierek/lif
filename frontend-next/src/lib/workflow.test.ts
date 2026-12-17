import { expect, test } from 'vitest';
import type { WorkflowQuery, WorkflowValueFragment } from '@/graphql/generated';
import { buildWorkflow, colorValue, createWorkflowStore, groupByStatus } from '@/lib/workflow';

const value = (name: string, extra: Partial<WorkflowValueFragment> = {}): WorkflowValueFragment => ({
  name,
  color: '',
  archive: null,
  short: null,
  symbol: null,
  description: null,
  rank: null,
  emphasis: null,
  roadmap: null,
  allowedParents: null,
  ...extra
});

// Names here are the test's own: the code under test must not know any.
const data: WorkflowQuery = {
  statuses: [value('qa', { color: '#ff8800', description: 'Being checked' }), value('shipped', { color: 'green', archive: true, short: 'X' })],
  types: [value('spike', { rank: 3, emphasis: true, roadmap: false, allowedParents: ['saga'] })],
  priorities: [value('urgent', { symbol: '!!' }), value('whenever')],
  createDefaults: { status: 'qa', type: 'spike', priority: 'whenever' }
};

test('builds entries in config order with the API fields and defaults for null', () => {
  const wf = buildWorkflow(data);
  expect(wf.ready).toBe(true);
  expect(wf.statuses.map((s) => [s.name, s.order])).toEqual([['qa', 0], ['shipped', 1]]);
  expect(wf.status('shipped')).toMatchObject({ short: 'X', archive: true, color: 'green', known: true });
  expect(wf.status('qa')).toMatchObject({ short: 'Q', archive: false });
  expect(wf.type('spike')).toMatchObject({ rank: 3, emphasis: true, roadmap: false, allowedParents: ['saga'] });
  expect(wf.priority('whenever').order).toBe(1);
  expect(wf.priority('urgent').symbol).toBe('!!');
  expect(wf.priority('whenever').symbol).toBe('');
  expect(wf.status('qa').description).toBe('Being checked');
  expect(wf.status('shipped').description).toBe('');
  expect(wf.defaults).toEqual({ status: 'qa', type: 'spike', priority: 'whenever' });
});

test('a name the configuration lacks reads as unknown, neutral and last', () => {
  const unknown = buildWorkflow(data).status('limbo');
  expect(unknown).toMatchObject({ name: 'limbo', color: '', known: false, order: Infinity, short: 'L', symbol: '', description: '' });
});

test('groupByStatus keeps every row: configured sections in order, then unknown ones by name', () => {
  const wf = buildWorkflow(data);
  const rows = [
    { id: 1, status: 'zeta' },
    { id: 2, status: 'shipped' },
    { id: 3, status: 'alpha' },
    { id: 4, status: 'zeta' }
  ];
  const sections = groupByStatus(wf, rows);
  expect(sections.map((s) => [s.status.name, s.status.known, s.rows.map((r) => r.id)])).toEqual([
    ['qa', true, []],
    ['shipped', true, [2]],
    ['alpha', false, [3]],
    ['zeta', false, [1, 4]]
  ]);
});

test('colorValue: hex as it is, a tone as a theme variable, empty as neutral', () => {
  expect(colorValue('#ff8800')).toBe('#ff8800');
  expect(colorValue('green')).toBe('var(--ctp-green, var(--muted-foreground))');
  expect(colorValue('')).toBe('var(--muted-foreground)');
});

test('the store retries a failed fetch and publishes once when it works', async () => {
  const store = createWorkflowStore();
  let published = 0;
  store.subscribe(() => published++);
  let calls = 0;
  const waits: number[] = [];
  await store.load(
    async () => {
      if (++calls < 3) throw new Error('server not up');
      return data;
    },
    async (ms) => void waits.push(ms)
  );
  expect(calls).toBe(3);
  expect(waits).toHaveLength(2);
  expect(published).toBe(1);
  expect(store.getSnapshot().ready).toBe(true);
});
