import { useRouterState } from '@tanstack/react-router';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { isFiltered } from '@/components/find/facet-state';
import { FoundNothing } from '@/components/find/found-nothing';
import type { DataViewState } from '@/components/data-view/data-view';
import { ItemTable, type TableHeads } from '@/components/items-table/item-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Stack } from '@/components/ui/stack';
import { itemActions, selectionActions, type ItemActionVerbs } from '@/lib/interaction-core';
import { startLiveStore } from '@/lib/live';
import { createLiveStore, type Row } from '@/lib/live-store';
import { orderRows, sortItems } from '@/lib/order';
import { narrow } from '@/lib/query-ids';
import { useOrderConfig } from '@/lib/use-order-config';
import { focusList, useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The item whose row the Archive view marks and focuses when it opens (`Open archive`). */
    reveal?: string;
    /** The control that led here is gone with its page: the view takes the focus to its first row, else to its search field. */
    arrive?: boolean;
  }
}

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
  /** What the column heads take from the page. */
  heads: TableHeads;
}

/**
 * The Archive view: the archived items in the table of List, without status sections, the last changed first while no sort is set. It
 * holds its own store and `itemChanged(onlyArchived)` feed, which live as long as the view: the main feed carries no archived row.
 */
export default function ArchiveView({ state, onChange, found, itemId, held, onOpen, verbs, onCount, checked, onCheckedChange, heads }: ArchiveViewProps) {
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
  const arrive = useRouterState({ select: (s) => s.location.state.arrive });
  // Once the rows of the archive and of the search are there, so that the focused row is not narrowed away.
  const settled = arrive === true && loaded && (!searching || found !== undefined);
  useEffect(() => {
    if (!settled) return;
    const frame = requestAnimationFrame(() => focusList(null));
    return () => cancelAnimationFrame(frame);
  }, [settled]);
  // "Open archive" names the row just archived: it is marked, which scrolls the list to it, and takes the focus once it is drawn.
  const reveal = useRouterState({ select: (s) => s.location.state.reveal });
  const there = reveal !== undefined && all.has(reveal);
  useEffect(() => {
    if (!there) return;
    let frame = 0;
    const focus = (tries: number) => {
      frame = requestAnimationFrame(() => {
        const row = document.querySelector(`[data-archive-view] [data-id="${CSS.escape(reveal)}"]`)?.closest('tr');
        if (row) row.focus();
        else if (tries > 0) focus(tries - 1);
      });
    };
    focus(60);
    return () => cancelAnimationFrame(frame);
  }, [there, reveal]);
  // Who has a child, archived or not: the menu offers its waves then.
  const parents = useMemo(() => new Set([...all.values(), ...live.values()].map((row) => row.parentId)), [all, live]);
  // The menu of one of several checked rows is theirs (D108): archived items take no step, so it copies them.
  const selected = useMemo(() => rows.filter((row) => checked.has(row.id)).map((row) => row.id), [rows, checked]);
  const checkedInMenu = (row: Row) => (selected.length > 1 && checked.has(row.id) ? selected.length : undefined);
  const actions = (row: Row) =>
    checkedInMenu(row)
      ? selectionActions(selected, { copy: verbs.copy })
      : itemActions(row.id, {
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
        checkedInMenu={checkedInMenu}
        empty={
          filtered ? (
            <FoundNothing state={state} total={all.size} onChange={onChange} />
          ) : (
            <EmptyState title="No archived items" message="Finished items you archive are kept here." />
          )
        }
        selected={itemId ?? reveal ?? null}
        onOpen={onOpen}
        checked={checked}
        onCheckedChange={onCheckedChange}
        heads={heads}
      />
    </Stack>
  );
}
