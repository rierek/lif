import type { Column } from '@/components/data-table/data-table';
import type { Entry, Workflow } from '@/lib/workflow';
import type { Line } from './model';

const names = (entries: readonly Entry[]) => entries.map((entry) => entry.name);

/** A cell function for item lines; a section line gets `other`. */
export const ofItem =
  <V>(get: (line: Line & { kind: 'item' }) => V, other: V) =>
  (line: Line) =>
    line.kind === 'item' ? get(line) : other;

/** The columns of the ItemTable without their cells (the table draws those). The page also hands them to the Columns menu in its bar. */
export function itemTableColumns(workflow: Workflow): Column<Line>[] {
  return [
    { id: 'status', title: 'Status', width: 140, order: names(workflow.statuses), value: ofItem((l) => l.row.status, null) },
    { id: 'type', title: 'Type', width: 110, order: names(workflow.types), value: ofItem((l) => l.row.type, null) },
    { id: 'priority', title: 'Priority', width: 120, order: names(workflow.priorities), value: ofItem((l) => l.row.priority, null) },
    { id: 'id', title: 'ID', width: 130, scale: 'nominal', value: ofItem((l) => l.row.id, null) },
    { id: 'title', title: 'Title', value: ofItem((l) => l.row.title, null) },
    // The tag facet of the page needs a column; it is hidden until a person shows it.
    {
      id: 'tags',
      title: 'Tags',
      width: 200,
      hidden: true,
      value: ofItem((l) => l.row.tags.join(', '), null),
      facet: (line) => (line.kind === 'item' ? line.row.tags : [])
    }
  ];
}
