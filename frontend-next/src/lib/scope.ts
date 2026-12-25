import type { Row } from '@/lib/live-store';
import type { Workflow } from '@/lib/workflow';

/** The IDs of the items with a child that is not done: only for those does Copy "with children" name anything. */
export function openParentIds(rows: Iterable<Row>, workflow: Pick<Workflow, 'status'>): Set<string> {
  const parents = new Set<string>();
  for (const row of rows) if (row.parentId && !workflow.status(row.status).archive) parents.add(row.parentId);
  return parents;
}

/** The IDs of the items that have children: the ones a view can be scoped to. */
export function scopableIds(rows: Iterable<Row>): Set<string> {
  const parents = new Set<string>();
  for (const row of rows) if (row.parentId) parents.add(row.parentId);
  return parents;
}
