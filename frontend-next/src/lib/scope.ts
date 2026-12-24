import type { Row } from '@/lib/live-store';

/** The IDs of the items that have children: the ones a view can be scoped to. */
export function scopableIds(rows: Iterable<Row>): Set<string> {
  const parents = new Set<string>();
  for (const row of rows) if (row.parentId) parents.add(row.parentId);
  return parents;
}
