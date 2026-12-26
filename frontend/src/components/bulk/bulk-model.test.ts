import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { BatchError, NoAnswerError } from '@/lib/mutate';
import { bulkChanges, checkedRows, failureText, linkedTo, linkIndex, outcomeOf, previewText, sharedFailure, undoOutcome, doneSentence } from './bulk-model';

const row = (id: string, rest: Partial<Row> = {}) => ({ id, etag: `e-${id}`, status: 'todo', type: 'task', priority: '', tags: [], blockingIds: [], blockedByIds: [], ...rest }) as Row;

describe('checkedRows', () => {
  it('keeps only the checked rows the list shows, in the order of the list', () => {
    expect(checkedRows(new Set(['b', 'a', 'gone']), [row('a'), row('b'), row('c')]).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('report texts', () => {
  const failure = (id: string, code: string, message: string) => ({ id, code, message });

  it('a conflict reads as on the conflict banner, without the etags of the server', () => {
    expect(failureText(failure('a', 'CONFLICT', 'etag mismatch: provided x, current is y'))).toBe('This item changed on disk since you opened it.');
    expect(failureText(failure('a', 'VALIDATION_ERROR', 'no such tag'))).toBe('no such tag');
  });

  it('says a text once only when several items share it', () => {
    expect(sharedFailure([failure('a', 'CONFLICT', 'one'), failure('b', 'CONFLICT', 'two')])).toBe('This item changed on disk since you opened it.');
    expect(sharedFailure([failure('a', 'X', 'one'), failure('b', 'X', 'two')])).toBeNull();
    expect(sharedFailure([failure('a', 'X', 'one')])).toBeNull();
  });

  it('an Undo that stopped midway is marked as one, a refused Undo undid nothing', () => {
    const stopped = new BatchError('write failed', 'FILE_ERROR', [failure('b', 'FILE_ERROR', 'disk full')], [{ id: 'a', etag: 'n' }], []);
    expect(undoOutcome(stopped)).toMatchObject({ kind: 'partial', undo: true, changed: 1, notChanged: 1 });
    expect(undoOutcome(new BatchError('no', 'CONFLICT', [failure('a', 'CONFLICT', 'etag')], [], [])).kind).toBe('undo-refused');
  });

  it('leaves out "already 0"', () => {
    expect(previewText(3, 3)).toBe('changes 3');
    expect(previewText(1, 3)).toBe('changes 1 · already 2');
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

describe('bulkChanges with links', () => {
  // x blocks a (stored on a), b (stored on x) and c (stored on both); d has no link.
  const x = row('x', { blockingIds: ['b', 'c'] });
  const a = row('a', { blockedByIds: ['x'] });
  const b = row('b');
  const c = row('c', { blockedByIds: ['x'] });
  const d = row('d');
  const live = [x, a, b, c, d];
  const links = linkIndex(live);
  const ids = (changes: { id: string }[]) => changes.map((change) => change.id);

  it('adds a link to the rows with none, skipping those linked on their own file, on X, or on both', () => {
    expect(bulkChanges([a, b, c, d], 'addBlockedBy', 'x', '', links)).toEqual([{ id: 'd', etag: 'e-d', patch: { addBlockedBy: ['x'] } }]);
    expect(bulkChanges([d, b], 'addBlocking', 'x', '', links)).toEqual([{ id: 'd', etag: 'e-d', patch: { addBlocking: ['x'] } }]);
  });

  it('adds no link between rows that are linked the other way round', () => {
    // x blocks b: b blocking x would close a cycle, so the pair counts as linked in either direction.
    expect(ids(bulkChanges([b], 'addBlocking', 'x', '', links))).toEqual([]);
    expect(ids(bulkChanges([a], 'addBlocking', 'x', '', links))).toEqual([]);
  });

  it('never links X to itself when X is checked too', () => {
    expect(ids(bulkChanges([x, d], 'addBlockedBy', 'x', '', links))).toEqual(['d']);
    expect(ids(bulkChanges([x, a], 'removeBlockedBy', 'x', '', links))).toEqual(['a']);
  });

  it('removes a link from the rows that have it in that direction, whichever file declares it', () => {
    expect(ids(bulkChanges([a, b, c, d], 'removeBlockedBy', 'x', '', links))).toEqual(['a', 'b', 'c']);
    expect(ids(bulkChanges([x, a], 'removeBlocking', 'a', '', links))).toEqual(['x']);
    expect(bulkChanges([a], 'removeBlocking', 'x', '', links)).toEqual([]);
    expect(bulkChanges([d], 'removeBlockedBy', 'x', '', links)).toEqual([]);
  });

  it('lists the items linked to the checked rows in one direction, with how many rows each is linked to', () => {
    expect([...linkedTo([a, b, d], 'blockedBy', links)]).toEqual([['x', 2]]);
    expect([...linkedTo([x], 'blocking', links)]).toEqual([['b', 1], ['c', 1], ['a', 1]]);
    expect(linkedTo([d], 'blockedBy', links).size).toBe(0);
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

  it('the item a stop names is not counted as unchanged when the server wrote its own file', () => {
    const error = new BatchError('x', 'FILE_ERROR', [failure('c', 'FILE_ERROR')], [{ id: 'a', etag: 'n' }, { id: 'c', etag: 'n' }], ['d']);
    expect(outcomeOf(error)).toMatchObject({ kind: 'partial', changed: 2, notChanged: 1 });
  });

  it('a failed first write writes nothing, so it is a refusal', () => {
    expect(outcomeOf(new BatchError('x', 'FILE_ERROR', [failure('a', 'FILE_ERROR')], [], ['b']))).toMatchObject({ kind: 'refused' });
  });

  it('a change without an answer may have been written, so it does not say that nothing changed', () => {
    const lost = { kind: 'error', message: 'No answer from the server. The items may have changed already.' };
    expect(outcomeOf(new NoAnswerError())).toEqual(lost);
    expect(undoOutcome(new NoAnswerError())).toEqual(lost);
  });

  it('any other error is a message', () => {
    expect(outcomeOf(new Error('offline'))).toEqual({ kind: 'error', message: 'offline' });
  });
});

describe('doneSentence of a removed parent', () => {
  const under = (...parents: string[]) => parents.map((parentId) => ({ parentId }) as Row);
  const sentence = (was: Row[]) => doneSentence('parent', '', was.length, (id) => (id === 'p' ? 'Plan' : id), was);
  it('names the parent they all had, and none for several or for one without a title', () => {
    expect([sentence(under('p', 'p')), sentence(under('p', 'q')), sentence(under('q', 'q'))]).toEqual(['Moved 2 items out of “Plan”.', 'Removed the parent of 2 items.', 'Removed the parent of 2 items.']);
  });
});

describe('doneSentence', () => {
  it('names the field and the value; links are only counted', () => {
    const title = () => 'A title that is far too long to stand in one sentence of the bar';
    expect([
      doneSentence('status', 'draft', 40, title),
      doneSentence('parent', 'x', 1, title),
      doneSentence('parent', '', 2, title),
      doneSentence('removeTags', 'api', 2, title),
      doneSentence('addBlocking', 'x', 2, title)
    ]).toEqual([
      'Set status of 40 items to draft.',
      'Moved 1 item to “A title that is far too long to stand i…”.',
      'Removed the parent of 2 items.',
      'Removed “api” from 2 items.',
      undefined
    ]);
  });
});
