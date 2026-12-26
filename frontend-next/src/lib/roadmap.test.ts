import { describe, expect, test } from 'vitest';
import type { ItemRowFragment, WorkflowQuery } from '@/graphql/generated';
import { workflow as builtIn } from '@/testing/items';
import { buildModel, flatten, isDone, noteText, type RoadmapView } from './roadmap';
import { roadmapOff } from './scope';
import { buildWorkflow } from './workflow';

const workflow = buildWorkflow(builtIn);

let tick = 0;
const row = (id: string, type: string, status: string, parentId: string | null = null, extra: Partial<ItemRowFragment> = {}): ItemRowFragment => ({
  id,
  slug: id,
  title: `Title ${id}`,
  type,
  status,
  priority: 'normal',
  tags: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  order: `a${++tick}`,
  etag: id,
  parentId,
  blockingIds: [],
  blockedByIds: [],
  archived: false,
  ...extra
});

const view = (over: Partial<RoadmapView> = {}): RoadmapView => ({ filtering: false, matched: new Set(), hideDone: false, fold: true, sort: [], ...over });
const keys = (rows: { key: string }[]) => rows.map((r) => r.key);

// The built-in workflow: statuses in-progress, todo, draft, completed (archive), scrapped (archive); types milestone 1, epic 2, feature 3, bug and task 4.
const sample = [
  row('m1', 'milestone', 'in-progress'),
  row('e1', 'epic', 'in-progress', 'm1'),
  row('f1', 'feature', 'todo', 'e1'),
  row('t1', 'task', 'completed', 'e1'),
  row('t2', 'task', 'completed', 'e1'),
  row('t3', 'task', 'todo', 'e1'),
  row('t4', 'task', 'scrapped', 'e1'),
  row('m2', 'milestone', 'todo'),
  row('m3', 'milestone', 'completed'),
  row('m4', 'milestone', 'scrapped'),
  row('t9', 'task', 'todo')
];

describe('buildModel', () => {
  const model = buildModel(sample, workflow);

  test('open lines first; loose roots go to Unscheduled; closed lines to one group per archive status, named after it', () => {
    expect(keys(model.open)).toEqual(['m1', 'm2']);
    expect(model.groups.map((g) => [g.key, g.title])).toEqual([
      ['g:unscheduled', 'Unscheduled'],
      ['g:completed', 'Completed'],
      ['g:scrapped', 'Scrapped']
    ]);
  });

  test('a closed group recedes by its status, Unscheduled only when every item in it is finished', () => {
    const [unscheduled, completed] = model.groups;
    expect([isDone(unscheduled!, workflow), isDone(completed!, workflow)]).toEqual([false, true]);
    const finished = buildModel([row('t9', 'task', 'completed'), row('t10', 'task', 'scrapped', 't9')], workflow);
    expect(isDone(finished.groups[0]!, workflow)).toBe(true);
  });

  test('the active line and its first active container start expanded', () => {
    expect([...model.expanded].sort()).toEqual(['e1', 'm1']);
  });

  test('a type hidden from roadmaps takes its subtree out', () => {
    const hidden: WorkflowQuery = { ...builtIn, types: builtIn.types.map((t) => (t.name === 'epic' ? { ...t, roadmap: false } : t)) };
    const m = buildModel(sample, buildWorkflow(hidden));
    expect(m.byKey.has('e1')).toBe(false);
    expect(m.byKey.has('t1')).toBe(false);
    expect(m.byKey.has('m1')).toBe(true);
  });

  test('roadmap: false on the leaf rank hides nothing (pkg/config: inert on a leaf)', () => {
    const hidden: WorkflowQuery = { ...builtIn, types: builtIn.types.map((t) => (t.name === 'task' ? { ...t, roadmap: false } : t)) };
    const m = buildModel(sample, buildWorkflow(hidden));
    expect(m.byKey.has('t1')).toBe(true);
  });

  test('the ranks are the fixed ones of the schema: without a rank-1 type there is no line, and the roots wait in Unscheduled', () => {
    const noLines: WorkflowQuery = { ...builtIn, types: builtIn.types.filter((t) => t.name !== 'milestone') };
    const m = buildModel(
      sample.filter((r) => r.type !== 'milestone').map((r) => (r.parentId?.startsWith('m') ? { ...r, parentId: null } : r)),
      buildWorkflow(noLines)
    );
    expect(m.open).toEqual([]);
    expect(m.groups[0].kids.map((k) => k.key).sort()).toEqual(['e1', 't9']);
  });
});

describe('a parent loop in the files', () => {
  test.each([
    ['of two', [row('a', 'task', 'todo', 'b'), row('b', 'task', 'todo', 'a')]],
    ['of three, with a child below it', [row('a', 'epic', 'todo', 'c'), row('b', 'feature', 'todo', 'a'), row('c', 'task', 'todo', 'b'), row('d', 'task', 'todo', 'c')]],
    ['of an item that is its own parent', [row('a', 'task', 'todo', 'a')]]
  ])('%s shows each of its items once', (_, loop) => {
    const model = buildModel([...sample, ...loop], workflow);
    const unscheduled = model.groups[0]!.kids.map((node) => node.key);
    expect(unscheduled).toEqual(['t9', 'a']);
    const rows = flatten(model, workflow, view({ fold: false }), new Set(model.byKey.keys()));
    for (const item of loop) expect(rows.filter((r) => r.key === item.id)).toHaveLength(1);
    // All else stands as without the loop.
    expect(keys(model.open)).toEqual(['m1', 'm2']);
  });
});

describe('flatten', () => {
  test('under a scope on a done element with done hidden, the way to it says nothing about "done"', () => {
    const model = buildModel(sample, workflow);
    const rows = flatten(model, workflow, view({ hideDone: true, scope: 't1' }), new Set(['m1', 'e1']));
    // The epic has an open task beside the scoped one: nothing may claim that all here is done.
    expect(rows.map((entry) => entry.key)).toEqual(['m1', 'e1']);
  });

  test('the sort key `blocked` puts the blocked siblings first', () => {
    const rows = flatten(model, workflow, view({ fold: false, sort: [{ id: 'blocked', desc: false }], blocked: new Set(['t4']) }), model.expanded);
    const siblings = keys(rows).filter((key) => ['f1', 't1', 't2', 't3', 't4'].includes(key));
    expect(siblings[0]).toBe('t4');
  });

  const model = buildModel(sample, workflow);

  test('a run of done siblings folds into one row; the order puts containers before work', () => {
    const rows = flatten(model, workflow, view(), model.expanded);
    expect(keys(rows).slice(0, 6)).toEqual(['m1', 'e1', 'f1', 't3', 'run:t1', 't4']);
    expect(rows.find((r) => r.key === 'run:t1')!.node.title).toBe('2 completed');
  });

  test('without folding the done siblings show one by one; closed groups never fold', () => {
    const rows = flatten(model, workflow, view({ fold: false }), model.expanded);
    expect(keys(rows)).toContain('t1');
    expect(keys(rows)).not.toContain('run:t1');
  });

  test('hide done drops closed work and the closed groups', () => {
    const rows = flatten(model, workflow, view({ hideDone: true }), model.expanded);
    expect(keys(rows)).not.toContain('t4');
    expect(keys(rows)).not.toContain('g:completed');
    expect(keys(rows)).toContain('g:unscheduled');
  });

  test('a filter shows the matches and their ancestors as context, and opens the way to them', () => {
    const rows = flatten(model, workflow, view({ filtering: true, matched: new Set(['t3']) }), new Set());
    expect(keys(rows)).toEqual(['m1', 'e1', 't3']);
    expect(rows.map((r) => r.context)).toEqual([true, true, false]);
  });

  test('an open container without rows shows a note; sections mark where guide lines start, run and end', () => {
    const rows = flatten(model, workflow, view(), new Set([...model.expanded, 'f1']));
    expect(rows.find((r) => r.key === 'f1#note')!.note).toBe('empty');
    const m1 = rows.find((r) => r.key === 'm1')!;
    expect(m1.sectionStart).toBe(true);
    const last = rows.filter((r) => r.through.includes(0)).at(-1)!;
    expect(last.ends).toContain(0);
  });

  test('two or more leaves of a non-default leaf type fold into one row per type', () => {
    const withBugs = [...sample, row('b1', 'bug', 'todo', 'e1'), row('b2', 'bug', 'completed', 'e1')];
    const m = buildModel(withBugs, workflow);
    expect(m.expanded.has('leaves:bug:e1')).toBe(true);
    const rows = flatten(m, workflow, view(), m.expanded);
    const set = rows.find((r) => r.key === 'leaves:bug:e1')!;
    expect(set.node.title).toBe('Bugs · 2 (1 open)');
    expect(keys(rows)).toContain('b1');
  });

  test('a sort key of the view orders the siblings instead of the roadmap order', () => {
    const rows = flatten(model, workflow, view({ sort: [{ id: 'title', desc: true }] }), model.expanded);
    expect(keys(rows).slice(0, 2)).toEqual(['m2', 'm1']);
  });
});

describe('the row under an open element without rows', () => {
  test('says what is true: how many the archive holds, that there is nothing, or that all is done; nothing without the numbers', () => {
    expect(noteText('empty', { total: 53 })).toBe('All 53 items are in the archive.');
    expect(noteText('empty', { total: 1 })).toBe('1 item is in the archive.');
    expect(noteText('empty', { total: 0 })).toBe('No items here');
    expect(noteText('empty', undefined)).toBe('');
    expect(noteText('done', undefined)).toBe('Everything here is done');
  });

  test('under a scope the element shows its note, the way to it says nothing', () => {
    const model = buildModel([row('m1', 'milestone', 'in-progress'), row('e1', 'epic', 'todo', 'm1')], workflow);
    const rows = flatten(model, workflow, view({ scope: 'e1' }), new Set(['m1', 'e1']));
    expect(rows.map((r) => [r.key, r.note, r.context])).toEqual([
      ['m1', undefined, true],
      ['e1', undefined, false],
      ['e1#note', 'empty', false]
    ]);
  });
});

describe('roadmapOff', () => {
  const hidden = buildWorkflow({ ...builtIn, types: builtIn.types.map((type) => (type.name === 'epic' ? { ...type, roadmap: false } : type)) });
  const rows = new Map(sample.map((entry) => [entry.id, entry]));

  test('says why the Roadmap does not show an item: its type, or a type above it', () => {
    expect(roadmapOff('e1', rows, hidden)).toBe('The Roadmap does not show items of this type.');
    expect(roadmapOff('t3', rows, hidden)).toBe('The Roadmap does not show what is under an item of type epic.');
    expect(roadmapOff('m1', rows, hidden)).toBeUndefined();
    expect(roadmapOff('t3', rows, workflow)).toBeUndefined();
  });
});
