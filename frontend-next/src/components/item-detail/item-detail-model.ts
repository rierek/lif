import type { Row } from '@/lib/live-store';
import { orderRows, type OrderConfig } from '@/lib/order';

/** An item as the relation lists name it: what `ItemRef` carries. */
export interface Ref {
  id: string;
  title: string;
  status: string;
}

/** One entry of a relation list. `here`: the link is written in the open item; else on the other item. */
export interface Relation extends Ref {
  here: boolean;
  /** The workflow marks the status `archive`: the entry shows as done, not as active. */
  done: boolean;
}

/**
 * The entries of `blockedBy` or `blocking`. `own` holds the ids the open item lists itself (`blockedByIds`,
 * `blockingIds`); an entry outside it is listed on the other item. A row of the live store, when there is one,
 * wins over the answer of the server: a title or status that changes stays right while the drawer is open.
 */
export function relations(
  refs: readonly Ref[],
  own: readonly string[],
  rows: ReadonlyMap<string, Row>,
  isArchive: (status: string) => boolean
): Relation[] {
  const mine = new Set(own);
  return refs.map((ref) => {
    const { id, title, status } = rows.get(ref.id) ?? ref;
    return { id, title, status, here: mine.has(id), done: isArchive(status) };
  });
}

/** The active blockers; one that `blockedBy` does not list comes from an ancestor. */
export function blockers(
  active: readonly Ref[],
  blockedBy: readonly Ref[],
  rows: ReadonlyMap<string, Row>
): (Ref & { fromParent: boolean })[] {
  const direct = new Set(blockedBy.map((ref) => ref.id));
  return active.map((ref) => ({ ...(rows.get(ref.id) ?? ref), fromParent: !direct.has(ref.id) }));
}

/**
 * The chain above an item, outermost first, the parent last. It ends at a parent the store lacks, which has no row.
 * `parentId` defaults to the parent of the item's row; an item without a row (archived) passes its own.
 */
export function ancestors(
  rows: ReadonlyMap<string, Row>,
  id: string,
  parentId: string | null | undefined = rows.get(id)?.parentId
): { id: string; row?: Row }[] {
  const chain: { id: string; row?: Row }[] = [];
  const seen = new Set([id]);
  for (let next = parentId; next && !seen.has(next); next = rows.get(next)?.parentId) {
    seen.add(next);
    const row = rows.get(next);
    chain.unshift({ id: next, row });
    if (!row) break;
  }
  return chain;
}

/** The direct children, in the default order of the list. */
export function children(rows: ReadonlyMap<string, Row>, id: string, config: OrderConfig): Row[] {
  const own: Row[] = [];
  for (const row of rows.values()) if (row.parentId === id) own.push(row);
  return orderRows(own, [], false, config);
}

/** The ids of the rows that list `id` in their own links: when one changes, the relation lists may be out of date. */
export function linkedTo(rows: ReadonlyMap<string, Row>, id: string): string {
  const ids: string[] = [];
  for (const row of rows.values()) if (row.blockingIds.includes(id) || row.blockedByIds.includes(id)) ids.push(row.id);
  return ids.sort().join(',');
}

/** The extra keys, sorted by key: a string stays plain text, any other value shows as JSON. */
export function extraEntries(extra: unknown): { key: string; value: string }[] {
  if (extra === null || typeof extra !== 'object') return [];
  return Object.entries(extra)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) }));
}

const stamp = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Local date and time to the minute. */
export const formatStamp = (iso: string): string => stamp.format(new Date(iso));

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60]
];

/** How long ago `iso` was ("3 days ago"), in the largest whole unit; under a minute reads "now". */
export function relativeStamp(iso: string, now = Date.now()): string {
  const seconds = (Date.parse(iso) - now) / 1000;
  const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? ['second', 1];
  return relative.format(unit === 'second' ? 0 : Math.trunc(seconds / size), unit);
}
