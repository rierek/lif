import { useMemo } from 'react';
import type { ConnectionState } from '@/lib/connection';
import type { ItemActionVerbs } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { openParentIds, roadmapOff, scopableIds } from '@/lib/scope';
import { useWorkflow } from '@/lib/workflow';

type Verbs = Pick<ItemActionVerbs, 'copy' | 'edit' | 'roadmap' | 'waves' | 'status' | 'complete' | 'scrap' | 'remove' | 'archive' | 'create' | 'itemOff'>;

/** What the menu of a row of a list offers for its item (`itemActions`): the page's verbs, narrowed to what fits the item. */
export function useRowActions(all: ReadonlyMap<string, Row>, verbs: Verbs, onScope: (id: string) => void, connection: ConnectionState) {
  const workflow = useWorkflow();
  const scopable = useMemo(() => scopableIds(all.values()), [all]);
  const openParents = useMemo(() => openParentIds(all.values(), workflow), [all, workflow]);
  return (row: Row) => ({
    ...verbs,
    title: row.title,
    childless: !openParents.has(row.id),
    scope: scopable.has(row.id) ? onScope : undefined,
    roadmapOff: roadmapOff(row.id, all, workflow),
    waves: scopable.has(row.id) ? verbs.waves : undefined,
    finished: workflow.status(row.status).archive,
    create: workflow.type(row.type).childTypes?.length === 0 ? undefined : verbs.create,
    connection
  });
}
