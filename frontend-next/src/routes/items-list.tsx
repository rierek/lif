import { Suspense, useMemo } from 'react';
import { isFiltered } from '@/components/find/facet-state';
import { ItemTable } from '@/components/items-table/item-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import { lazyPart } from '@/lib/lazy-part';
import type { Row } from '@/lib/live-store';
import { orderRows, type OrderConfig } from '@/lib/order';
import type { Found } from '@/lib/use-find';
import { scopableIds } from '@/lib/scope';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

const FoundNothing = lazyPart(() => import('@/components/find/found-nothing').then((m) => m.FoundNothing));

interface ItemsListProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The open item, whether its sheet is still held (for the focus return), and how a row opens it. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  /** What the menu of a row asks of the page: Edit, Complete, Scrap, Delete. */
  verbs: Pick<ItemActionVerbs, 'edit' | 'complete' | 'scrap' | 'remove' | 'create'>;
  /** The checked item IDs, and with `onCheckedChange` the boxes (none on a phone). */
  checked: ReadonlySet<string>;
  onCheckedChange?: (checked: ReadonlySet<string>) => void;
}

/** The List view: the table of the found items, sorted, under the toolbar of the page; the columns are in its View settings. */
export default function ItemsList({ state, onChange, found, itemId, held, onOpen, verbs, checked, onCheckedChange }: ItemsListProps) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const live = connection === 'live';

  const config = useMemo<OrderConfig>(
    () => ({
      statuses: workflow.statuses.map((e) => e.name),
      priorities: workflow.priorities.map((e) => e.name),
      types: workflow.types.map((e) => e.name),
      defaultPriority: workflow.defaults.priority
    }),
    [workflow]
  );
  const searching = state.search.trim() !== '';
  const rows = useMemo(() => orderRows(found, state.sort, searching, config), [found, state.sort, searching, config]);

  useReturnFocus(itemId, held);

  const scopable = useMemo(() => scopableIds(all.values()), [all]);
  const actions = (row: Row) =>
    itemActions(row.id, {
      ...verbs,
      // While rows are checked a click toggles a row, so the menu offers the way in.
      open: checked.size > 0 ? onOpen : undefined,
      scope: scopable.has(row.id) ? (id) => onChange({ ...state, scope: id }) : undefined,
      archived: workflow.status(row.status).archive,
      create: workflow.type(row.type).childTypes?.length === 0 ? undefined : verbs.create,
      connection
    });

  const filtered = isFiltered(state);
  return (
    <ItemTable
      rows={rows}
      loading={!workflow.ready || (all.size === 0 && !live)}
      filtered={filtered}
      state={state}
      onStateChange={onChange}
      actions={actions}
      empty={
        filtered ? (
          <Suspense fallback={null}>
            <FoundNothing state={state} total={all.size} onChange={onChange} />
          </Suspense>
        ) : (
          <EmptyState
            message={
              <>
                No items yet. Create one with <Text variant="code">lif create</Text>.
              </>
            }
          />
        )
      }
      selected={itemId}
      onOpen={onOpen}
      checked={checked}
      onCheckedChange={onCheckedChange}
    />
  );
}
