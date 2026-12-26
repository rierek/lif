import type { Row } from '@/lib/live-store';

/** The live rows an ID set names, in the server's order. An ID the store does not hold (yet) is skipped. */
export function rowsOf(ids: readonly string[], rows: ReadonlyMap<string, Row>): Row[] {
  const found: Row[] = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (row) found.push(row);
  }
  return found;
}

/** What the list says when the first 50 are not all there is. */
export const moreText = (count: number) => `${count} more, type to narrow`;

/** The distinct types of the rows an ID set names, in the configured type order (`position` of a type name; unknown types last). */
export function typesOf(ids: readonly string[], rows: ReadonlyMap<string, Row>, position: (type: string) => number): string[] {
  const types = new Set<string>();
  for (const id of ids) {
    const row = rows.get(id);
    if (row) types.add(row.type);
  }
  return [...types].sort((a, b) => position(a) - position(b) || a.localeCompare(b));
}

/** The line about what the list leaves out: the live items that are not in the eligible set of the `held` items (0: an item not created yet). */
export function leftOut(live: number, eligible: number, held = 1): string {
  const count = Math.max(0, live - eligible);
  const these = held === 0 ? 'a new item' : held === 1 ? 'this item' : `these ${held} items`;
  return `Not shown: ${count} ${count === 1 ? 'item' : 'items'} that cannot hold ${these} (type rules, ${held ? 'own descendants, ' : ''}finished items)`;
}
