import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isOwnSort, orderRows, siblingGroup, siblingPlaces, sortItems, type OrderKey, type Orderable } from './order';

interface FixtureItem extends Omit<Orderable, 'parentId'> {
  parent: string;
}
interface Fixture {
  config: { statuses: string[]; priorities: string[]; types: string[]; defaultPriority: string };
  items: FixtureItem[];
  cases: { name: string; key: OrderKey; desc: boolean; expected: string[] }[];
}

const fixture: Fixture = JSON.parse(readFileSync(resolve(__dirname, '../../../pkg/item/testdata/order-fixture.json'), 'utf8'));
const items = fixture.items.map(({ parent, ...rest }): Orderable => ({ ...rest, parentId: parent }));

describe('order fixture', () => {
  it.each(fixture.cases)('$name', ({ key, desc, expected }) => {
    expect(sortItems(items, key, desc, fixture.config).map((item) => item.id)).toEqual(expected);
  });

  it('gives the same order whatever the input order was', () => {
    for (const { key, desc, expected } of fixture.cases.filter((c) => c.key !== 'order')) {
      expect(sortItems([...items].reverse(), key, desc, fixture.config).map((item) => item.id)).toEqual(expected);
    }
  });
});

describe('orderRows by the Blocked mark', () => {
  const row = (id: string, title: string, priority: string): Orderable => ({ id, title, status: 'todo', type: 'task', priority });
  const rows = [row('1', 'Émile', 'low'), row('2', 'Zoe', 'high'), row('3', 'Anna', 'normal'), row('4', 'Mia', 'high')];
  const config = { statuses: ['todo'], priorities: ['high', 'normal', 'low'], types: ['task'], defaultPriority: 'normal', blocked: new Set(['1', '3']) };
  const ids = (sort: { id: string; desc: boolean }[], searching = false) => orderRows(rows, sort, searching, config).map((item) => item.id);

  it.each([false, true])('leads with the blocked rows, descending: %s, and leaves the rest of the order as it was', (desc) => {
    expect(ids([{ id: 'blocked', desc }])).toEqual(['3', '1', '4', '2']);
    // While a search is on, what was there is the server's order.
    expect(ids([{ id: 'blocked', desc }], true)).toEqual(['1', '3', '2', '4']);
  });

  it('breaks the ties of the mark by the next key, in its direction', () => {
    expect(ids([{ id: 'blocked', desc: false }, { id: 'title', desc: false }])).toEqual(['3', '1', '4', '2']);
    expect(ids([{ id: 'blocked', desc: false }, { id: 'title', desc: true }])).toEqual(['1', '3', '2', '4']);
  });
});

describe('orderRows by several keys', () => {
  const rows = items.filter((item) => item.id !== '');
  const ids = (sort: { id: string; desc: boolean }[]) => orderRows(rows, sort, false, fixture.config).map((item) => item.id);

  it('skips a key it does not know, also the manual order behind another key, and sorts by the rest', () => {
    const title = { id: 'title', desc: true };
    for (const id of ['bogus', 'constructor', 'order']) {
      expect(ids([title, { id, desc: false }])).toEqual(ids([title]));
      if (id !== 'order') expect(ids([{ id, desc: false }, title])).toEqual(ids([title]));
    }
    expect(ids([{ id: 'bogus', desc: true }])).toEqual(ids([]));
  });

  it.each(fixture.cases.filter((c) => c.key !== 'order' && c.key !== 'updated' && c.key !== 'created'))('one key gives the order of sortItems: $name', ({ key, desc, expected }) => {
    expect(ids([{ id: key, desc }])).toEqual(expected);
  });

  it('breaks the ties of the first key with the second, also when the first is an order key', () => {
    const groups = (list: string[]) => {
      const out = new Map<string, string[]>();
      for (const id of list) {
        const row = rows.find((r) => r.id === id)!;
        out.set(row.priority || fixture.config.defaultPriority, [...(out.get(row.priority || fixture.config.defaultPriority) ?? []), row.title.toLowerCase()]);
      }
      return [...out.values()];
    };
    const asc = groups(ids([{ id: 'priority', desc: false }, { id: 'title', desc: false }]));
    const desc = groups(ids([{ id: 'priority', desc: false }, { id: 'title', desc: true }]));
    expect(asc.some((g) => g.length > 1)).toBe(true);
    for (const g of asc) expect(g).toEqual([...g].sort());
    for (const g of desc) expect(g).toEqual([...g].sort().reverse());
  });

  it.each(['updated', 'created'] as const)('sorts by %s from old to new, and from new to old when descending', (id) => {
    const at = (row: Orderable) => Date.parse((id === 'updated' ? row.updatedAt : row.createdAt) ?? '');
    const dated = rows.filter((row) => !Number.isNaN(at(row)));
    const order = (desc: boolean) => orderRows(dated, [{ id, desc }], false, fixture.config).map(at);
    expect(dated.length).toBeGreaterThan(2);
    expect(order(false)).toEqual([...order(false)].sort((a, b) => a - b));
    expect(order(true)).toEqual([...order(false)].reverse());
  });

  it('sorts by a key of its own that the Go side does not know, and keeps the default order for an unknown one', () => {
    expect(isOwnSort([{ id: 'type', desc: false }, { id: 'tags', desc: true }])).toBe(true);
    expect(isOwnSort([{ id: 'nonsense', desc: false }])).toBe(false);
    expect(ids([{ id: 'nonsense', desc: false }])).toEqual(sortItems(rows, 'default-flat', false, fixture.config).map((i) => i.id));
  });
});

describe('siblings', () => {
  const config = { statuses: ['todo', 'done'], priorities: [], types: [], defaultPriority: '' };
  const item = (id: string, order: string, more: Partial<Orderable> = {}): Orderable => ({ id, title: id, status: 'todo', type: 'task', parentId: 'p', order, ...more });
  const rows = new Map([item('a', 'c'), item('b', 'b'), item('z', ''), item('d', 'a', { status: 'done' }), item('o', 'a', { parentId: 'q' }), item('t', '', { parentId: null })].map((row) => [row.id, row]));

  it('are those of the same parent and status, in the hand order', () => {
    expect(siblingGroup(rows, rows.get('a')!, config).map((row) => row.id)).toEqual(['b', 'a', 'z']);
    expect(siblingGroup(rows, rows.get('t')!, config).map((row) => row.id)).toEqual(['t']);
  });

  it('have their place among those of their status', () => {
    const places = siblingPlaces([rows.get('b')!, rows.get('a')!, rows.get('d')!]);
    expect([places.get('b'), places.get('a'), places.get('d')]).toEqual([{ at: 1, of: 2 }, { at: 2, of: 2 }, { at: 1, of: 1 }]);
  });
});
