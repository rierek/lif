// What changed since the last visit of Start. A visit is compared by versions, not by times: a file edited by hand or pulled
// from another machine carries an older time or none, while its etag (the hash of the file) differs. Pure; `use-visit.ts`
// keeps the record in the browser.

/** Every item as it was seen: `[etag, status]` by ID. */
export type Versions = Readonly<Record<string, readonly [string, string]>>;

export interface Visit {
  /** Milliseconds since the epoch. */
  at: number;
  rows: Versions;
}

export interface VisitRecord {
  /** What the list compares with; `null` while this browser has not seen an earlier visit. */
  base: Visit | null;
  /** What was seen latest. */
  last: Visit;
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The latest time a `Date` holds: beyond it the heading of the section could not be written. */
const LAST_TIME = 8.64e15;
const isVisit = (value: unknown): value is Visit => isObject(value) && Math.abs((value as Visit).at) <= LAST_TIME && typeof (value as Visit).at === 'number' && isObject((value as Visit).rows);

/** The record as stored; anything else (damaged, another format) is no record. */
export function parseRecord(text: string | null): VisitRecord | null {
  try {
    const record = JSON.parse(text ?? 'null') as VisitRecord | null;
    return record && isVisit(record.last) && (record.base === null || isVisit(record.base)) ? record : null;
  } catch {
    return null;
  }
}

/** This long out of sight, and Start begins a new visit. */
export const NEW_VISIT_MS = 30 * 60_000;

export const versionsOf = (rows: Iterable<{ id: string; etag: string; status: string }>): Versions => Object.fromEntries([...rows].map((row) => [row.id, [row.etag, row.status] as const]));

/** Start opens or becomes visible again. A record that shares no item with a store that has items is another project's: none. */
export function arrive(stored: VisitRecord | null, rows: Versions, now: number): VisitRecord {
  const ids = Object.keys(rows);
  const record = stored && ids.length > 0 && !ids.some((id) => id in stored.last.rows) ? null : stored;
  if (!record) return { base: null, last: { at: now, rows } };
  if (now - record.last.at < NEW_VISIT_MS) return record;
  return { base: record.last, last: { at: now, rows: record.last.rows } };
}

/** Start is left or its tab hidden: what is there now was seen. */
export const leave = (base: Visit | null, rows: Versions, now: number): VisitRecord => ({ base, last: { at: now, rows } });

/** What happened to one item since the base visit; `was` holds the old status when it changed. */
export type Change = { kind: 'new' } | { kind: 'status'; was: string } | { kind: 'edited' };

/** Newest change first; equal times (one batch write) by ID, so the same rows show on every load. */
export const newestFirst = (a: { id: string; updatedAt?: string | null }, b: { id: string; updatedAt?: string | null }) =>
  (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') || a.id.localeCompare(b.id);

export function changesSince<T extends { id: string; etag: string; status: string; updatedAt?: string | null }>(base: Versions, rows: readonly T[]) {
  const changed = rows.flatMap((row): { row: T; change: Change }[] => {
    const seen = base[row.id];
    if (seen?.[0] === row.etag) return [];
    return [{ row, change: !seen ? { kind: 'new' } : seen[1] !== row.status ? { kind: 'status', was: seen[1] } : { kind: 'edited' } }];
  });
  changed.sort((a, b) => newestFirst(a.row, b.row));
  const here = new Set(rows.map((row) => row.id));
  return { changed, gone: Object.keys(base).filter((id) => !here.has(id)).length };
}
