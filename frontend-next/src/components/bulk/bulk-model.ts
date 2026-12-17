import type { ItemPatch, Row } from '@/lib/live-store';
import { BatchError, type BatchFailure, type ItemChange } from '@/lib/mutate';

/** The checked rows the list shows, in the order of the list. The table keeps the keys of rows that left the view; the bar counts and changes only these. */
export function checkedRows(checked: ReadonlySet<string>, rows: readonly Row[]): Row[] {
  return checked.size === 0 ? [] : rows.filter((row) => checked.has(row.id));
}

/** The checked IDs the list shows (the same set as `checkedRows`), or `checked` itself when none has left. */
export function pruneChecked(checked: ReadonlySet<string>, rows: readonly Row[]): ReadonlySet<string> {
  const shown = checkedRows(checked, rows);
  return shown.length === checked.size ? checked : new Set(shown.map((row) => row.id));
}

/** The fields a bulk change sets to one value (`parent`: an item ID, or `''` for none), and the two that add a tag to the rows or remove one. */
export type BulkField = 'status' | 'type' | 'priority' | 'parent' | 'addTags' | 'removeTags';

const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The spelling of `tag` the row stores, or `undefined` (tags compare without case). */
export const tagOf = (row: Row, tag: string) => row.tags.find((have) => sameTag(have, tag));

function patchOf(row: Row, field: BulkField, value: string, defaultPriority: string): ItemPatch | null {
  switch (field) {
    case 'addTags':
      return tagOf(row, value) === undefined ? { addTags: [value] } : null;
    case 'removeTags': {
      const have = tagOf(row, value);
      return have === undefined ? null : { removeTags: [have] };
    }
    case 'parent':
      return (row.parentId ?? '') === value ? null : { parent: value };
    case 'priority':
      return (row.priority || defaultPriority) === value ? null : { priority: value };
    default:
      return row[field] === value ? null : { [field]: value };
  }
}

/**
 * The changes that set `field` to `value` on the rows: one per row that lacks it, each based on the etag of its live row.
 * A row without a priority has the default one. `addTags` adds the tag to the rows without it, `removeTags` removes it from the
 * rows with it; both ignore case, and removal names the tag as the row stores it.
 */
export function bulkChanges(rows: readonly Row[], field: BulkField, value: string, defaultPriority = ''): ItemChange[] {
  return rows.flatMap((row) => {
    const patch = patchOf(row, field, value, defaultPriority);
    return patch ? [{ id: row.id, etag: row.etag, patch }] : [];
  });
}

/** An item the action created before it wrote the rows (a new parent). */
export interface Created {
  id: string;
  title: string;
}

/** What the bar tells after a bulk write; `created` is the item the action made first, which exists whatever the write did. */
export type BulkOutcome = Result & { created?: Created };

type Result =
  | { kind: 'done'; count: number }
  /** The server refused the call and wrote nothing. `again`: a refusal is a conflict, so repeating the action on the current rows may work. */
  | { kind: 'refused'; failures: readonly BatchFailure[]; again: boolean }
  /** A write failed after `changed` items were written: it stopped at `stoppedAt`; `notChanged` items (that one and the rest) are as they were. */
  | { kind: 'partial'; changed: number; stoppedAt: BatchFailure; notChanged: number }
  /** Anything else: the connection is stale, the server did not answer, an unknown error. */
  | { kind: 'error'; message: string };

export function outcomeOf(error: unknown): BulkOutcome {
  if (!(error instanceof BatchError)) return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  if (error.written.length > 0) {
    const stoppedAt = error.failures[0] ?? { id: error.skipped[0] ?? '', code: error.code ?? '', message: error.message };
    return { kind: 'partial', changed: error.written.length, stoppedAt, notChanged: error.skipped.length + 1 };
  }
  return { kind: 'refused', failures: error.failures, again: error.failures.some((failure) => failure.code === 'CONFLICT') };
}
