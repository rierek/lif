import type { Row } from '@/lib/live-store';
import { groupByStatus, type Entry as WorkflowEntry, type Workflow } from '@/lib/workflow';

/** One table line: a section heading of a status (with the IDs of its items, also while folded), or an item. */
export type Line =
  | { kind: 'section'; status: WorkflowEntry; count: number; open: boolean; ids: readonly string[] }
  | { kind: 'item'; row: Row };

export const lineKey = (line: Line) => (line.kind === 'section' ? `section:${line.status.name}` : line.row.id);

/**
 * The lines of the table: each configured status heads its items (empty ones included), then
 * each status the configuration lacks; without, the items alone. Rows keep the order they come in. A status in `folded` keeps its
 * heading and its count, and loses its items.
 */
export function buildLines(workflow: Workflow, rows: Iterable<Row>, folded: readonly string[] = []): Line[] {
  const lines: Line[] = [];
  for (const section of groupByStatus(workflow, rows)) {
    const open = !folded.includes(section.status.name);
    lines.push({ kind: 'section', status: section.status, count: section.rows.length, open, ids: section.rows.map((row) => row.id) });
    if (open) for (const row of section.rows) lines.push({ kind: 'item', row });
  }
  return lines;
}

/** The keys the table draws as checked: the checked items, and each section whose items are all checked. */
export function checkedKeys(lines: readonly Line[], checked: ReadonlySet<string>): ReadonlySet<string> {
  const keys = new Set(checked);
  for (const line of lines) {
    if (line.kind === 'section' && line.ids.length > 0 && line.ids.every((id) => checked.has(id))) keys.add(lineKey(line));
  }
  return keys;
}

/**
 * The checked items after the table changed `shown` (`checkedKeys`) to `next`. A section key stands for all items of the section, also
 * folded ones. It counts when the change picks that box alone, or every line (the header box, Mod+A) or no line (the header box off);
 * a Shift range that only crosses a heading picks no group. Escape (an empty `next`) clears all.
 */
export function pickChecked(lines: readonly Line[], checked: ReadonlySet<string>, shown: ReadonlySet<string>, next: ReadonlySet<string>): ReadonlySet<string> {
  if (next.size === 0) return next;
  const has = (line: Line) => next.has(lineKey(line));
  const changed = lines.filter((line) => has(line) !== shown.has(lineKey(line)));
  const groups = changed.length === 1 || !lines.some(has) || lines.every((line) => has(line) || (line.kind === 'section' && line.ids.length === 0));
  const result = new Set(checked);
  for (const line of changed) {
    for (const id of line.kind === 'item' ? [line.row.id] : groups ? line.ids : []) {
      if (has(line)) result.add(id);
      else result.delete(id);
    }
  }
  return result;
}
