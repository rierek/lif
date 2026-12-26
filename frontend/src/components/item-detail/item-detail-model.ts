import { byKey, nestedLines } from '@/components/item-edit/extra-keys-model';
import type { Row } from '@/lib/live-store';
import { sortItems, type OrderConfig } from '@/lib/order';

/** An item as the relation lists name it: what `ItemRef` carries. */
export interface Ref {
  id: string;
  title: string;
  status: string;
  type: string;
}

/** One entry of a relation list. `here`: the link is written in the open item; else on the other item. */
export interface Relation extends Ref {
  here: boolean;
}

/**
 * The entries of `blockedBy` or `blocking`. `own` holds the ids the open item lists itself (`blockedByIds`,
 * `blockingIds`); an entry outside it is listed on the other item. A row of the live store, when there is one,
 * wins over the answer of the server: a title or status that changes stays right while the drawer is open.
 */
export function relations(refs: readonly Ref[], own: readonly string[], rows: ReadonlyMap<string, Row>): Relation[] {
  const mine = new Set(own);
  return refs.map((ref) => {
    const { id, title, status, type } = rows.get(ref.id) ?? ref;
    return { id, title, status, type, here: mine.has(id) };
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

/** The direct children by status, then hand order, then priority, type and title: the order a move changes. */
export function children(rows: ReadonlyMap<string, Row>, id: string, config: OrderConfig): Row[] {
  const own: Row[] = [];
  for (const row of rows.values()) if (row.parentId === id) own.push(row);
  return sortItems(own, 'default', false, config);
}

/** The ids of the rows that list `id` in their own links: when one changes, the relation lists may be out of date. */
export function linkedTo(rows: ReadonlyMap<string, Row>, id: string): string {
  const ids: string[] = [];
  for (const row of rows.values()) if (row.blockingIds.includes(id) || row.blockedByIds.includes(id)) ids.push(row.id);
  return ids.sort().join(',');
}

/** The extra keys, sorted by key: a string stays plain text, a list or a map shows as indented lines. */
export function extraEntries(extra: unknown): { key: string; value: string }[] {
  if (extra === null || typeof extra !== 'object') return [];
  return Object.entries(extra)
    .sort(([a], [b]) => byKey(a, b))
    .map(([key, value]) => ({ key, value: nestedLines(value) }));
}

// The Swedish locale writes the ISO-like order year-month-day with a 24 hour clock in every browser; the time zone stays the person's own.
const stamp = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Local date and time to the minute, ISO-like: "2026-11-14 14:02". */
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

/** What the drawer's last ask was based on. */
export interface Asked {
  /** The state of the store that the answer depends on besides the item: blocked set, links here, ancestors. */
  outer: string;
  /** The active blockers of the answer and the status of each in the store; `null` before the first answer. */
  active: string | null;
  /** The etag of the stored row when the ask went out. */
  etag: string | undefined;
  /** The answer on screen when the ask was noted. */
  answer: unknown;
}

/** One ask or none: the new `last` and whether to send. `ready` is false while the server's blocked answer for the store on screen is out. */
export function nextAsk(last: Asked | null, now: Asked & { ready: boolean; answerEtag: string | undefined }): { ask: boolean; last: Asked | null } {
  if (!now.ready) return { ask: false, last };
  const stale = now.etag !== undefined && now.answerEtag !== undefined && now.etag !== now.answerEtag;
  const noted: Asked = { outer: now.outer, active: now.active, etag: now.etag, answer: now.answer };
  // The query that started with the first render; the first answer brings the blockers and, for an archived item, its parent: no change.
  if (!last) return { ask: stale, last: noted };
  if (last.answer === undefined && now.answer !== undefined && !stale) return { ask: false, last: noted };
  // A later answer brings its own active blockers: they move the key, they are no reason to ask again.
  if (now.answer !== last.answer && now.outer === last.outer && !stale) return { ask: false, last: noted };
  const changed = last.outer !== now.outer || last.active !== now.active || (stale && last.etag !== now.etag);
  // A version the answer already holds is noted too: the file may go back to an earlier one, which is then a change.
  return changed ? { ask: true, last: noted } : { ask: false, last: stale ? last : noted };
}
