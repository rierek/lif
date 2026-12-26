import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { linkIndex } from './bulk-model';
import { afterPatch, inverseChanges, withLinks } from './undo';

const row = (rest: Partial<Row> = {}) =>
  ({ id: 'a', etag: 'e1', status: 'todo', type: 'task', priority: 'normal', tags: [], parentId: null, order: '', blockingIds: [], blockedByIds: [], ...rest }) as Row;
const inverse = (before: Partial<Row>, after: Partial<Row>) => inverseChanges([row(before)], [row({ etag: 'e2', ...after })]);

describe('inverseChanges', () => {
  it('takes an Archive back with `archived` alone, on the etag the write returned, and an Unarchive too', () => {
    expect(afterPatch(row({ archived: false }), { archived: true }, 'e2')).toMatchObject({ archived: true, etag: 'e2', status: 'todo' });
    expect(inverse({ archived: false }, { archived: true })).toEqual([{ id: 'a', etag: 'e2', patch: { archived: false } }]);
    expect(inverse({ archived: true }, { archived: false })).toEqual([{ id: 'a', etag: 'e2', patch: { archived: true } }]);
  });

  it('sets status, type and priority back', () => {
    expect(inverse({}, { status: 'done' })).toEqual([{ id: 'a', etag: 'e2', patch: { status: 'todo' } }]);
    expect(inverse({}, { type: 'bug' })).toEqual([{ id: 'a', etag: 'e2', patch: { type: 'task' } }]);
    expect(inverse({}, { priority: 'high' })).toEqual([{ id: 'a', etag: 'e2', patch: { priority: 'normal' } }]);
    expect(inverse({ priority: '' }, { priority: 'high' })[0].patch).toEqual({ priority: '' });
  });

  it('removes the tags the change added and adds back the ones it removed, never sending the whole list', () => {
    expect(inverse({ tags: ['x'] }, { tags: ['x', 'new'] })[0].patch).toEqual({ removeTags: ['new'] });
    expect(inverse({ tags: ['x', 'y'] }, { tags: ['x'] })[0].patch).toEqual({ addTags: ['y'] });
    // Tags compare without case; the server accepts only lowercase in addTags.
    expect(inverse({ tags: ['Ui'] }, { tags: [] })[0].patch).toEqual({ addTags: ['ui'] });
    expect(inverse({ tags: ['Ui'] }, { tags: ['ui'] })).toEqual([]);
  });

  it('puts the old parent back, or clears the new one', () => {
    expect(inverse({ parentId: 'p' }, { parentId: 'q' })[0].patch).toEqual({ parent: 'p' });
    expect(inverse({ parentId: null }, { parentId: 'q' })[0].patch).toEqual({ parent: '' });
    expect(inverse({ parentId: 'p' }, { parentId: null })[0].patch).toEqual({ parent: 'p' });
  });

  it('restores the order the parent change cleared', () => {
    expect(inverse({ parentId: 'p', order: 'm' }, { parentId: 'q', order: '' })[0].patch).toEqual({ parent: 'p', order: 'm' });
    // An item that had no order has nothing to restore.
    expect(inverse({ parentId: 'p', order: '' }, { parentId: 'q', order: '' })[0].patch).toEqual({ parent: 'p' });
  });

  it('removes the links the change added and adds back the ones it removed, in both directions', () => {
    expect(inverse({ blockedByIds: ['x'] }, { blockedByIds: ['x', 'y'] })[0].patch).toEqual({ removeBlockedBy: ['y'] });
    expect(inverse({ blockedByIds: ['x', 'y'] }, { blockedByIds: ['x'] })[0].patch).toEqual({ addBlockedBy: ['y'] });
    expect(inverse({ blockingIds: [] }, { blockingIds: ['z'] })[0].patch).toEqual({ removeBlocking: ['z'] });
    expect(inverse({ blockingIds: ['z'] }, { blockingIds: [] })[0].patch).toEqual({ addBlocking: ['z'] });
  });

  it('adds a link back on the checked item even when the other item declared it', () => {
    // x.blocking has a; the bulk change removed it from a's blocked-by view. The undo adds it on a.
    expect(inverse({ blockedByIds: ['x'] }, { blockedByIds: [] })).toEqual([{ id: 'a', etag: 'e2', patch: { addBlockedBy: ['x'] } }]);
  });

  it('sends nothing for a row that did not change, and only for the rows that were written', () => {
    expect(inverse({}, {})).toEqual([]);
    const written = [row({ id: 'b', etag: 'e9', status: 'done' })];
    expect(inverseChanges([row({ id: 'a' }), row({ id: 'b' })], written)).toEqual([{ id: 'b', etag: 'e9', patch: { status: 'todo' } }]);
  });
});

describe('afterPatch', () => {
  it('applies the patch fields and takes the etag the server named', () => {
    const after = afterPatch(row({ tags: ['Ui'], blockedByIds: ['x'] }), { status: 'done', addTags: ['new'], removeTags: ['ui'], addBlockedBy: ['y'], removeBlockedBy: ['x'] }, 'e7');
    expect(after).toMatchObject({ status: 'done', tags: ['new'], blockedByIds: ['y'], etag: 'e7' });
  });

  it('clears the order with a new parent and keeps it otherwise', () => {
    expect(afterPatch(row({ parentId: 'p', order: 'm' }), { parent: 'q' }, 'e7')).toMatchObject({ parentId: 'q', order: '' });
    expect(afterPatch(row({ parentId: 'p', order: 'm' }), { parent: 'p' }, 'e7')).toMatchObject({ parentId: 'p', order: 'm' });
    expect(afterPatch(row({ parentId: 'p', order: 'm' }), { parent: '' }, 'e7')).toMatchObject({ parentId: null, order: '' });
  });
});

describe('withLinks', () => {
  it('gives a row the links the other item declares, in both directions', () => {
    const rows = [row({ id: 'a' }), row({ id: 'x', blockingIds: ['a'] }), row({ id: 'y', blockedByIds: ['a'] })];
    const [a] = withLinks(rows, linkIndex(rows));
    expect(a).toMatchObject({ blockedByIds: ['x'], blockingIds: ['y'] });
  });
});
