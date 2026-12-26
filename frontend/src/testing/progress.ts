// What the server answers for `progress` on the sample rows (pkg/roadmap/progress.go), for stories only: the app never counts.
import type { ItemRowFragment } from '@/graphql/generated';
import type { Progress } from '@/lib/progress';
import { workflow } from '@/testing/items';

const archived = workflow.statuses.filter((s) => s.archive).map((s) => s.name);
const containers = new Set(workflow.types.filter((t) => t.rank !== null && t.rank !== undefined && t.rank <= 3).map((t) => t.name));

/** Every item of a container type and every item with children: all items below it; the second archive status (dropped) counts nowhere. */
export function progressOf(rows: readonly ItemRowFragment[]): Progress[] {
  const below = (id: string): ItemRowFragment[] => rows.filter((r) => r.parentId === id).flatMap((r) => [r, ...below(r.id)]);
  return rows
    .filter((r) => containers.has(r.type) || rows.some((o) => o.parentId === r.id))
    .map(({ id }) => {
      const counted = below(id).filter((r) => r.status !== archived[1]);
      const completed = counted.filter((r) => archived.includes(r.status)).length;
      return { id, completed, total: counted.length, percent: counted.length ? Math.floor((completed * 100) / counted.length) : 0 };
    })
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

export const progressById = (rows: readonly ItemRowFragment[]) => new Map(progressOf(rows).map((entry) => [entry.id, entry]));
