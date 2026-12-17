import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sortItems, type OrderKey, type Orderable } from './order';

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
