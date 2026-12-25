import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isFiltered } from '@/components/find/facet-state';
import { FoundNothing } from '@/components/find/found-nothing';
import type { DataViewState } from '@/components/data-view/data-view';
import { ItemTable } from '@/components/items-table/item-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Stack } from '@/components/ui/stack';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import { startLiveStore } from '@/lib/live';
import { createLiveStore, type Row } from '@/lib/live-store';
import { orderRows, sortItems } from '@/lib/order';
import { narrow } from '@/lib/query-ids';
import { useOrderConfig } from '@/lib/use-order-config';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

export interface ArchiveCount {
  /** The rows the view shows. */
  rows: readonly Row[];
  /** Every archived item. */
  total: number;
  /** Their map, for the values the filters offer. */
  all: ReadonlyMap<string, Row>;
}

interface ArchiveViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** The IDs the server found for the search and filters, `undefined` while none is on. */
  found: readonly string[] | undefined;
  /** The open item, whether its sheet is still held (for the focus return), and how a row opens it. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  verbs: Pick<ItemActionVerbs, 'copy' | 'waves' | 'unarchive'>;
  onCount: (count: ArchiveCount) => void;
  /** The checked item IDs, and with `onCheckedChange` the boxes (none on a phone). The palette hears nothing of them. */
  checked: ReadonlySet<string>;
  onCheckedChange?: (checked: ReadonlySet<string>) => void;
}

/**
 * The Archive view: the archived items in the table of List, without status sections, the last changed first while no sort is set. It
 * holds its own store and `itemChanged(onlyArchived)` feed, which live as long as the view: the main feed carries no archived row.
 */
export default function ArchiveView({ state, onChange, found, itemId, held, onOpen, verbs, onCount, checked, onCheckedChange }: ArchiveViewProps) {
  const [store] = useState(() => createLiveStore());
  useEffect(() => startLiveStore(store, true), [store]);
  const { rows: all } = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const loaded = useSyncExternalStore(store.subscribe, store.loaded);
  const { rows: live } = useSnapshot();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const config = useOrderConfig();
  const searching = state.search.trim() !== '';
  const rows = useMemo(() => {
    const shown = found ? narrow(all, found) : [...all.values()];
    if (state.sort.length > 0) return orderRows(shown, state.sort, searching, config);
    return searching ? shown : sortItems(shown, 'updated', false, config);
  }, [all, found, state.sort, searching, config]);
  useEffect(() => onCount({ rows, total: all.size, all }), [rows, all, onCount]);
  useReturnFocus(itemId, held);
  // Who has a child, archived or not: the menu offers its waves then.
  const parents = useMemo(() => new Set([...all.values(), ...live.values()].map((row) => row.parentId)), [all, live]);
  const actions = (row: Row) =>
    itemActions(row.id, {
      // While rows are checked a click toggles a row, so the menu offers the way in.
      open: checked.size > 0 ? onOpen : undefined,
      copy: verbs.copy,
      waves: parents.has(row.id) ? verbs.waves : undefined,
      unarchive: verbs.unarchive && ((id, trigger) => verbs.unarchive!(id, trigger, row.title)),
      childless: !parents.has(row.id),
      finished: true,
      archived: true,
      connection
    });
  const filtered = isFiltered(state);
  return (
    <Stack data-archive-view="">
      <ItemTable
        rows={rows}
        loading={!workflow.ready || !loaded}
        // No sections by status in the archive, narrowed or not.
        filtered
        state={state}
        onStateChange={onChange}
        actions={actions}
        empty={
          filtered ? (
            <FoundNothing state={state} total={all.size} onChange={onChange} />
          ) : (
            <EmptyState title="No archived items" message="Finished items you archive are kept here." />
          )
        }
        selected={itemId}
        onOpen={onOpen}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
    </Stack>
  );
}
