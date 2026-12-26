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
 * folded ones; the table changes it only through the section's own box, the header box or Mod+A, never through a Shift range
 * (`checkInRange`). Escape (an empty `next`) clears all.
 */
export function pickChecked(lines: readonly Line[], checked: ReadonlySet<string>, shown: ReadonlySet<string>, next: ReadonlySet<string>): ReadonlySet<string> {
  if (next.size === 0) return next;
  const result = new Set(checked);
  for (const line of lines) {
    const on = next.has(lineKey(line));
    if (on === shown.has(lineKey(line))) continue;
    for (const id of line.kind === 'item' ? [line.row.id] : line.ids) {
      if (on) result.add(id);
      else result.delete(id);
    }
  }
  return result;
}
