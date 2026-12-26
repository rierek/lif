import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { items } from '@/testing/items';
import { blockedEntries } from './blocked-causes';

const row = (id: string, parentId: string | null = null, extra: Partial<Row> = {}): Row => ({ ...items[0]!, id, parentId, blockedByIds: [], blockingIds: [], ...extra });
const rows = (...list: Row[]) => new Map(list.map((r) => [r.id, r]));
const blocked = (id: string, ...by: string[]) => ({ id, activeBlockers: by.map((b) => ({ id: b })) });

describe('blockedEntries', () => {
  it('lists an item with a blocker of its own, in either link direction, and names it before an inherited one', () => {
    const store = rows(row('epic'), row('by', 'epic', { blockedByIds: ['one'] }), row('held', null), row('holder', null, { blockingIds: ['held'] }));
    expect(blockedEntries([blocked('by', 'up', 'one'), blocked('held', 'holder')], store)).toEqual([
      { id: 'by', blockers: ['one'], below: 0 },
      { id: 'held', blockers: ['holder'], below: 0 }
    ]);
  });

  it('counts an item that waits only through a listed ancestor there, not as an entry of its own', () => {
    const store = rows(row('epic', null, { blockedByIds: ['b'] }), row('feature', 'epic'), row('task', 'feature'), row('own', 'epic', { blockedByIds: ['c'] }));
    expect(blockedEntries([blocked('epic', 'b'), blocked('feature', 'b'), blocked('task', 'b'), blocked('own', 'c', 'b')], store)).toEqual([
      { id: 'epic', blockers: ['b'], below: 3 },
      { id: 'own', blockers: ['c'], below: 0 }
    ]);
  });

  it('lists an item whose blocked ancestor is not in the answer (it is finished), and survives a parent cycle', () => {
    const store = rows(row('task', 'done'), row('done'), row('a', 'b'), row('b', 'a'));
    expect(blockedEntries([blocked('task', 'x')], store)).toEqual([{ id: 'task', blockers: ['x'], below: 0 }]);
    expect(() => blockedEntries([blocked('a', 'x'), blocked('b', 'x')], store)).not.toThrow();
  });
});
