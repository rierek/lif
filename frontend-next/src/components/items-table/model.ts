import type { Row } from '@/lib/live-store';
import { groupByStatus, type Entry as WorkflowEntry, type Workflow } from '@/lib/workflow';

/** One table line: a section heading of a status, or an item. */
export type Line =
  | { kind: 'section'; status: WorkflowEntry; count: number }
  | { kind: 'item'; row: Row };

export const lineKey = (line: Line) => (line.kind === 'section' ? `section:${line.status.name}` : line.row.id);

/** Manual order as `lif list --sort order` shows it: items with an order first by it, then by title, then by ID. */
export function compareManual(a: Row, b: Row): number {
  if ((a.order !== '') !== (b.order !== '')) return a.order !== '' ? -1 : 1;
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  const [ta, tb] = [a.title.toLowerCase(), b.title.toLowerCase()];
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The lines of the table. With `sections` each configured status heads its items (empty ones included), then
 * each status the configuration lacks; without, the items alone in the same order, for the table to sort.
 */
export function buildLines(workflow: Workflow, rows: Iterable<Row>, sections: boolean): Line[] {
  const lines: Line[] = [];
  for (const section of groupByStatus(workflow, rows)) {
    if (sections) lines.push({ kind: 'section', status: section.status, count: section.rows.length });
    for (const row of section.rows.sort(compareManual)) lines.push({ kind: 'item', row });
  }
  return lines;
}
