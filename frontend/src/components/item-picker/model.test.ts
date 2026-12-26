import { expect, test } from 'vitest';
import { listing } from '@/components/combobox/combobox-logic';
import type { Row } from '@/lib/live-store';
import { leftOut, moreText, rowsOf, typesOf } from './model';

const row = (id: string, type = 'task'): Row => ({
  id,
  slug: id,
  title: `Item ${id}`,
  status: 'todo',
  type,
  priority: 'normal',
  tags: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  order: 'a0',
  etag: `e-${id}`,
  parentId: null,
  blockingIds: [],
  blockedByIds: [],
  archived: false
});
const store = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]));

test('5,000 live rows: the list shows the first 50 in the server order and counts the rest', () => {
  const live = store(Array.from({ length: 5000 }, (_, i) => row(`i-${i}`)));
  // The server answers in its own order (here: reversed), and names one ID the store does not hold.
  const ids = ['gone', ...[...live.keys()].reverse()];
  const found = rowsOf(ids, live);
  expect(found).toHaveLength(5000);
  const { shown, more } = listing({ source: found, query: '', limit: 50, label: (r) => r.title, filter: false, canCreate: false });
  expect(shown).toHaveLength(50);
  expect(shown[0].id).toBe('i-4999');
  expect(moreText(more)).toBe('4950 more, type to narrow');
});

test('the types of the eligible set come in the configured order, once each', () => {
  const live = store([row('a', 'task'), row('b', 'epic'), row('c', 'task'), row('d', 'milestone'), row('e', 'odd')]);
  const position = (type: string) => ['milestone', 'epic', 'task'].indexOf(type) >= 0 ? ['milestone', 'epic', 'task'].indexOf(type) : Infinity;
  expect(typesOf(['a', 'b', 'c', 'd', 'e', 'unknown'], live, position)).toEqual(['milestone', 'epic', 'task', 'odd']);
});

test('the line about what is left out counts live items minus the eligible set', () => {
  expect(leftOut(300, 120)).toContain('Not shown: 180 items that cannot hold this item');
  expect(leftOut(5, 4)).toContain('Not shown: 1 item that');
  expect(leftOut(3, 3)).toContain('Not shown: 0 items');
  // An item that does not exist yet has no descendants.
  expect(leftOut(3, 2, 0)).toContain('cannot hold a new item (type rules, finished items)');
});
