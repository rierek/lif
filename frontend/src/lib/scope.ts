import type { Row } from '@/lib/live-store';
import type { Workflow } from '@/lib/workflow';

/** The IDs of the items with a child that is not done: only for those does Copy "with children" name anything. */
export function openParentIds(rows: Iterable<Row>, workflow: Pick<Workflow, 'status'>): Set<string> {
  const parents = new Set<string>();
  for (const row of rows) if (row.parentId && !workflow.status(row.status).archive) parents.add(row.parentId);
  return parents;
}

/** The fixed leaf rank of the schema (pkg/config): ranks 1 to 3 hold work; a type without a rank is a leaf. */
export const LEAF_RANK = 4;

/** The Roadmap leaves out items of this type and what is under them: `roadmap: false` on a container rank (inert on the leaf rank). */
export const hiddenInRoadmap = (type: string, workflow: Pick<Workflow, 'type'>): boolean => {
  const { rank, roadmap } = workflow.type(type);
  return (rank ?? LEAF_RANK) < LEAF_RANK && !roadmap;
};

/** Why the Roadmap does not show item `id`, or `undefined`. */
export function roadmapOff(id: string, rows: ReadonlyMap<string, Row>, workflow: Pick<Workflow, 'type'>): string | undefined {
  const seen = new Set<string>();
  for (let row = rows.get(id); row && !seen.has(row.id); row = row.parentId ? rows.get(row.parentId) : undefined) {
    seen.add(row.id);
    if (hiddenInRoadmap(row.type, workflow)) return row.id === id ? 'The Roadmap does not show items of this type.' : `The Roadmap does not show what is under an item of type ${row.type}.`;
  }
  return undefined;
}

/** The IDs of the items that have children: the ones a view can be scoped to. */
export function scopableIds(rows: Iterable<Row>): Set<string> {
  const parents = new Set<string>();
  for (const row of rows) if (row.parentId) parents.add(row.parentId);
  return parents;
}
