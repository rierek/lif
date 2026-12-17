import type { Row } from '@/lib/live-store';

/** The checked rows the list shows, in the order of the list. The table keeps the keys of rows that left the view; the bar counts and changes only these. */
export function checkedRows(checked: ReadonlySet<string>, rows: readonly Row[]): Row[] {
  return checked.size === 0 ? [] : rows.filter((row) => checked.has(row.id));
}

/** The checked IDs the list shows (the same set as `checkedRows`), or `checked` itself when none has left. */
export function pruneChecked(checked: ReadonlySet<string>, rows: readonly Row[]): ReadonlySet<string> {
  const shown = checkedRows(checked, rows);
  return shown.length === checked.size ? checked : new Set(shown.map((row) => row.id));
}
