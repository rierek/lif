import type { Row } from '@/lib/live-store';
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

/** The fields a bulk change sets to one value. */
export type BulkField = 'status' | 'type' | 'priority';

const valueOf = (row: Row, field: BulkField, defaultPriority: string) => (field === 'priority' ? row.priority || defaultPriority : row[field]);

/**
 * The changes that set `field` to `value` on the rows: one per row that lacks it, each based on the etag of its live row.
 * A row without a priority has the default one.
 */
export function bulkChanges(rows: readonly Row[], field: BulkField, value: string, defaultPriority = ''): ItemChange[] {
  return rows
    .filter((row) => valueOf(row, field, defaultPriority) !== value)
    .map((row) => ({ id: row.id, etag: row.etag, patch: { [field]: value } }));
}

/** What the bar tells after a bulk write. */
export type BulkOutcome =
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
