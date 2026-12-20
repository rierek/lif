import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import type { OrderConfig } from '@/lib/order';
import { ancestors, blockers, children, extraEntries, linkedTo, formatStamp, relations, relativeStamp } from './item-detail-model';

const row = (id: string, rest: Partial<Row> = {}): Row =>
  ({ id, title: id, status: 'todo', type: 'task', priority: 'normal', order: '', blockingIds: [], blockedByIds: [], parentId: null, ...rest }) as Row;
const store = (...rows: Row[]) => new Map(rows.map((r) => [r.id, r]));
const config: OrderConfig = { statuses: ['todo', 'done'], priorities: ['high', 'normal'], types: ['task'], defaultPriority: 'normal' };

describe('relations', () => {
  it('says where the link is written', () => {
    const refs = [
      { id: 'a', title: 'A', status: 'todo', type: 'task' },
      { id: 'b', title: 'B', status: 'done', type: 'bug' }
    ];
    expect(relations(refs, ['a'], store())).toEqual([
      { id: 'a', title: 'A', status: 'todo', type: 'task', here: true },
      { id: 'b', title: 'B', status: 'done', type: 'bug', here: false }
    ]);
  });
  it('prefers the live row over the answer of the server', () => {
    const entries = relations([{ id: 'a', title: 'old', status: 'todo', type: 'task' }], [], store(row('a', { title: 'new', status: 'done', type: 'bug' })));
    expect(entries[0]).toMatchObject({ title: 'new', status: 'done', type: 'bug' });
  });
});

describe('blockers', () => {
  it('labels a blocker that blockedBy does not list as from a parent', () => {
    const a = { id: 'a', title: 'A', status: 'todo', type: 'task' };
    const p = { id: 'p', title: 'P', status: 'todo', type: 'task' };
    expect(blockers([a, p], [a], store()).map((b) => [b.id, b.fromParent])).toEqual([
      ['a', false],
      ['p', true]
    ]);
  });
});

describe('ancestors', () => {
  it('lists the chain outermost first, the parent last', () => {
    const rows = store(row('x', { parentId: 'p' }), row('p', { parentId: 'g' }), row('g'));
    expect(ancestors(rows, 'x').map((a) => a.id)).toEqual(['g', 'p']);
  });
  it('ends at a parent the store lacks, without a row', () => {
    const chain = ancestors(store(row('x', { parentId: 'gone' })), 'x');
    expect(chain).toEqual([{ id: 'gone', row: undefined }]);
  });
  it('stops at a cycle', () => {
    const rows = store(row('x', { parentId: 'y' }), row('y', { parentId: 'x' }));
    expect(ancestors(rows, 'x').map((a) => a.id)).toEqual(['y']);
  });
  it('starts at the parent it is given, for an item the store lacks', () => {
    const rows = store(row('p', { parentId: 'g' }), row('g'));
    expect(ancestors(rows, 'archived', 'p').map((a) => a.id)).toEqual(['g', 'p']);
  });
  it('is empty for an item without parent', () => {
    expect(ancestors(store(row('x')), 'x')).toEqual([]);
  });
});

describe('children', () => {
  it('returns the direct children only, in the default order', () => {
    const rows = store(
      row('p'),
      row('late', { parentId: 'p', order: 'b' }),
      row('early', { parentId: 'p', order: 'a' }),
      row('grand', { parentId: 'early' }),
      row('other')
    );
    expect(children(rows, 'p', config).map((r) => r.id)).toEqual(['early', 'late']);
  });
});

describe('linkedTo', () => {
  it('names the rows that list the item in their own links, in a stable order', () => {
    const rows = store(row('b', { blockingIds: ['x'] }), row('a', { blockedByIds: ['x'] }), row('c'));
    expect(linkedTo(rows, 'x')).toBe('a,b');
  });
});

describe('extraEntries', () => {
  it('sorts by key, keeps a string plain and shows any other value as JSON', () => {
    expect(extraEntries({ z: 'text', a: 3, m: { k: [1] }, n: null, t: true })).toEqual([
      { key: 'a', value: '3' },
      { key: 'm', value: '{"k":[1]}' },
      { key: 'n', value: 'null' },
      { key: 't', value: 'true' },
      { key: 'z', value: 'text' }
    ]);
  });
  it('is empty without extra', () => {
    expect(extraEntries(null)).toEqual([]);
    expect(extraEntries(undefined)).toEqual([]);
  });
});

describe('relativeStamp', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('names the largest whole unit, past and near', () => {
    expect(relativeStamp('2026-12-17T11:59:40Z', now)).toBe(new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(0, 'second'));
    expect(relativeStamp('2026-12-17T11:00:00Z', now)).toBe(new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-1, 'hour'));
    expect(relativeStamp('2026-12-14T12:00:00Z', now)).toBe(new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-3, 'day'));
    expect(relativeStamp('2024-12-17T12:00:00Z', now)).toBe(new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-2, 'year'));
  });
});

describe('formatStamp', () => {
  it('writes the local date and time to the minute, year first, 24 hour clock', () => {
    const d = new Date(2026, 10, 14, 14, 2, 59); // local time, so the test holds in every zone
    expect(formatStamp(d.toISOString())).toBe('2026-11-14 14:02');
    expect(formatStamp(new Date(2026, 0, 5, 0, 7).toISOString())).toBe('2026-01-05 00:07');
  });
});
