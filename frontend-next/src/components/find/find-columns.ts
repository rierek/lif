import { CircleDot, Flag, Shapes, Tag } from 'lucide-react';
import type { Column } from '@/components/data-table/data-table';
import type { Row } from '@/lib/live-store';
import type { Workflow } from '@/lib/workflow';

/**
 * The fields of an item the toolbar offers: Status, Type, Priority and Tags filter and sort; ID, Title, Updated and Created only sort.
 * The sort ids are the keys `lib/order.ts` knows (`updated`, `created`), plus `type` and `tags`, which the table sorts itself.
 * A value list is complete without a hit: the workflow names, and every tag of the store (`tags`).
 */
export function findColumns(workflow: Workflow, tags: readonly string[]): Column<Row>[] {
  const names = (entries: readonly { name: string }[]) => entries.map((e) => e.name);
  return [
    { id: 'status', title: 'Status', glyph: CircleDot, order: names(workflow.statuses), value: (r) => r.status, facet: (r) => [r.status] },
    { id: 'type', title: 'Type', glyph: Shapes, order: names(workflow.types), value: (r) => r.type, facet: (r) => [r.type] },
    {
      id: 'priority',
      title: 'Priority',
      glyph: Flag,
      order: names(workflow.priorities),
      value: (r) => r.priority || workflow.defaults.priority,
      // The server reads an item without a priority (none or empty) as the default one, so the count does the same.
      facet: (r) => [r.priority || workflow.defaults.priority]
    },
    { id: 'tags', title: 'Tags', glyph: Tag, order: tags, value: (r) => r.tags.join(', '), facet: (r) => r.tags },
    { id: 'id', title: 'ID', scale: 'nominal', value: (r) => r.id },
    { id: 'title', title: 'Title', value: (r) => r.title },
    { id: 'updated', title: 'Updated', scale: 'time', value: (r) => r.updatedAt ?? null },
    { id: 'created', title: 'Created', scale: 'time', value: (r) => r.createdAt ?? null }
  ];
}
