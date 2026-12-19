import type { Column } from '@/components/data-table/data-table';
import { blockedStore } from '@/lib/blocked';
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
    // The order of the roadmap (plan sec. 20.2, 20.4): Type as a glyph, Title, ID, Status, Blocked, Priority.
    { id: 'type', title: 'Type', width: 72, order: names(workflow.types), value: ofItem((l) => l.row.type, null) },
    { id: 'title', title: 'Title', value: ofItem((l) => l.row.title, null) },
    { id: 'id', title: 'ID', width: 130, scale: 'nominal', value: ofItem((l) => l.row.id, null) },
    { id: 'status', title: 'Status', width: 140, order: names(workflow.statuses), value: ofItem((l) => l.row.status, null) },
    // The server's blocked state, not a row field: the table re-sorts when the set changes (ItemTable subscribes to it).
    { id: 'blocked', title: 'Blocked', width: 88, value: ofItem((l) => (blockedStore.getIds().has(l.row.id) ? 'Blocked' : null), null) },
    { id: 'priority', title: 'Priority', width: 120, order: names(workflow.priorities), value: ofItem((l) => l.row.priority, null) },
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
