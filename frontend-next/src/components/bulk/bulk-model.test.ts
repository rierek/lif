import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { BatchError } from '@/lib/mutate';
import { bulkChanges, checkedRows, outcomeOf, pruneChecked } from './bulk-model';

const row = (id: string, rest: Partial<Row> = {}) => ({ id, etag: `e-${id}`, status: 'todo', type: 'task', priority: '', tags: [], ...rest }) as Row;

describe('pruneChecked', () => {
  it('drops the keys of rows the list no longer shows', () => {
    const checked = new Set(['a', 'b', 'gone']);
    expect([...pruneChecked(checked, [row('a'), row('b'), row('c')])]).toEqual(['a', 'b']);
  });

  it('returns the same set when every key is shown, so a render does not loop', () => {
    const checked = new Set(['a']);
    expect(pruneChecked(checked, [row('a'), row('b')])).toBe(checked);
  });

  it('checkedRows keeps the list order, not the order of checking', () => {
    expect(checkedRows(new Set(['b', 'a']), [row('a'), row('b'), row('c')]).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('bulkChanges with tags', () => {
  const rows = [row('a', { tags: ['ui'] }), row('b', { tags: ['UI', 'x'] }), row('c')];

  it('adds a tag to the rows without it, ignoring case, each with its live etag', () => {
    expect(bulkChanges(rows, 'addTags', 'ui')).toEqual([{ id: 'c', etag: 'e-c', patch: { addTags: ['ui'] } }]);
    expect(bulkChanges(rows, 'addTags', 'x').map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('removes a tag from the rows with it, naming it as the row stores it', () => {
    expect(bulkChanges(rows, 'removeTags', 'ui')).toEqual([
      { id: 'a', etag: 'e-a', patch: { removeTags: ['ui'] } },
      { id: 'b', etag: 'e-b', patch: { removeTags: ['UI'] } }
    ]);
    expect(bulkChanges(rows, 'removeTags', 'nope')).toEqual([]);
  });
});

describe('bulkChanges with a parent', () => {
  const rows = [row('a'), row('b', { parentId: 'p' }), row('c', { parentId: 'q' })];

  it('moves the rows whose parent differs, each with its live etag', () => {
    expect(bulkChanges(rows, 'parent', 'p')).toEqual([
      { id: 'a', etag: 'e-a', patch: { parent: 'p' } },
      { id: 'c', etag: 'e-c', patch: { parent: 'p' } }
    ]);
  });

  it('clears the parent of the rows that have one (an empty value), not of those without', () => {
    expect(bulkChanges(rows, 'parent', '')).toEqual([
      { id: 'b', etag: 'e-b', patch: { parent: '' } },
      { id: 'c', etag: 'e-c', patch: { parent: '' } }
    ]);
  });
});

describe('bulkChanges', () => {
  const rows = [row('a'), row('b', { status: 'in-progress' }), row('c', { type: 'bug' })];

  it('changes only the rows that lack the value, each with its live etag', () => {
    expect(bulkChanges(rows, 'status', 'in-progress')).toEqual([
      { id: 'a', etag: 'e-a', patch: { status: 'in-progress' } },
      { id: 'c', etag: 'e-c', patch: { status: 'in-progress' } }
    ]);
    expect(bulkChanges(rows, 'type', 'bug').map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('reads a row without a priority as the default one', () => {
    const list = [row('a'), row('b', { priority: 'high' })];
    expect(bulkChanges(list, 'priority', 'normal', 'normal').map((c) => c.id)).toEqual(['b']);
    expect(bulkChanges(list, 'priority', 'high', 'normal').map((c) => c.id)).toEqual(['a']);
  });

  it('is empty when every row has the value', () => {
    expect(bulkChanges(rows, 'priority', '', '')).toEqual([]);
  });
});

describe('outcomeOf', () => {
  const failure = (id: string, code = 'CONFLICT') => ({ id, code, message: `m ${id}` });

  it('a refusal writes nothing and offers Apply again only for a conflict', () => {
    const conflict = new BatchError('x', 'CONFLICT', [failure('a'), failure('b', 'VALIDATION_ERROR')], [], []);
    expect(outcomeOf(conflict)).toEqual({ kind: 'refused', failures: conflict.failures, again: true });
    const other = new BatchError('x', 'VALIDATION_ERROR', [failure('a', 'VALIDATION_ERROR')], [], []);
    expect(outcomeOf(other)).toMatchObject({ kind: 'refused', again: false });
  });

  it('a stop midway counts the written items and the one it stopped at with the rest', () => {
    const error = new BatchError('x', 'FILE_ERROR', [failure('c', 'FILE_ERROR')], [{ id: 'a', etag: 'n' }, { id: 'b', etag: 'n' }], ['d', 'e']);
    expect(outcomeOf(error)).toEqual({ kind: 'partial', changed: 2, stoppedAt: failure('c', 'FILE_ERROR'), notChanged: 3 });
  });

  it('a failed first write writes nothing, so it is a refusal', () => {
    expect(outcomeOf(new BatchError('x', 'FILE_ERROR', [failure('a', 'FILE_ERROR')], [], ['b']))).toMatchObject({ kind: 'refused' });
  });

  it('any other error is a message', () => {
    expect(outcomeOf(new Error('offline'))).toEqual({ kind: 'error', message: 'offline' });
  });
});
