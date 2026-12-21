import { Ban, CircleDot, Construction, Flag, Shapes, Tag } from 'lucide-react';
import type { Column } from '@/components/data-table/data-table';
import type { Row } from '@/lib/live-store';
import { NO, YES } from './item-filter';
import type { Workflow } from '@/lib/workflow';

/** The IDs behind the two flag fields. */
export interface Blocks {
  /** The IDs the server judges blocked (itself or an ancestor). */
  blocked: ReadonlySet<string>;
  /** The IDs of the items that actively block another one (`blockingIds`). */
  blocking: ReadonlySet<string>;
}
const NO_BLOCKS: Blocks = { blocked: new Set(), blocking: new Set() };

/**
 * The fields of an item the toolbar offers: Status, Type, Priority and Tags filter and sort; Blocked and Blocking (Yes or No) only filter; ID,
 * Title, Updated and Created only sort. `blocks` holds the IDs the server judges blocked and those that actively block another item.
 * The sort ids are the keys `lib/order.ts` knows (`updated`, `created`), plus `type` and `tags`, which the table sorts itself.
 * A value list is complete without a hit: the workflow names, and every tag of the store (`tags`).
 */
export function findColumns(workflow: Workflow, tags: readonly string[], blocks: Blocks = NO_BLOCKS): Column<Row>[] {
  const names = (entries: readonly { name: string }[]) => entries.map((e) => e.name);
  const flag = (id: string, title: string, glyph: Column<Row>['glyph'], ids: ReadonlySet<string>): Column<Row> => ({
    id,
    title,
    glyph,
    flag: true,
    order: [YES, NO],
    value: (r) => (ids.has(r.id) ? YES : NO),
    facet: (r) => [ids.has(r.id) ? YES : NO]
  });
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
    flag('blocked', 'Blocked', Ban, blocks.blocked),
    flag('blocking', 'Blocking', Construction, blocks.blocking),
    { id: 'id', title: 'ID', scale: 'nominal', value: (r) => r.id },
    { id: 'title', title: 'Title', value: (r) => r.title },
    { id: 'updated', title: 'Updated', scale: 'time', value: (r) => r.updatedAt ?? null },
    { id: 'created', title: 'Created', scale: 'time', value: (r) => r.createdAt ?? null }
  ];
}
