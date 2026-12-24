import type { Row } from '@/lib/live-store';
import { groupByStatus, type Entry as WorkflowEntry, type Workflow } from '@/lib/workflow';

/** One table line: a section heading of a status, or an item. */
export type Line =
  | { kind: 'section'; status: WorkflowEntry; count: number; open: boolean }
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
    lines.push({ kind: 'section', status: section.status, count: section.rows.length, open });
    if (open) for (const row of section.rows) lines.push({ kind: 'item', row });
  }
  return lines;
}
