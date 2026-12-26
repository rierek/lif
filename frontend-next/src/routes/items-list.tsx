import { useNavigate } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { Suspense, useContext, useEffect, useMemo } from 'react';
import { isFiltered } from '@/components/find/facet-state';
import { ItemTable, type TableHeads } from '@/components/items-table/item-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { useOrderConfig } from '@/lib/use-order-config';
import { AppOverlaysContext } from '@/lib/app-overlays';
import { useBreakpoint } from '@/lib/breakpoints';
import { shareChecked } from '@/lib/bulk-selection';
import { itemActions, selectionActions, type ItemActionVerbs } from '@/lib/interaction-core';
import { lazyPart } from '@/lib/lazy-part';
import type { Row } from '@/lib/live-store';
import { orderRows } from '@/lib/order';
import type { Found } from '@/lib/use-find';
import { useRowActions } from '@/lib/row-actions';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useSingleKeys } from '@/lib/single-keys';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { searchToView, viewToSearch } from '@/lib/view-url';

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
  /** What the menu of a row asks of the page: Edit, Complete, Scrap, Archive, Delete. */
  verbs: Pick<ItemActionVerbs, 'copy' | 'edit' | 'roadmap' | 'waves' | 'complete' | 'scrap' | 'remove' | 'archive' | 'create'>;
  /** "New item" of the list of a store without any item. */
  onNewItem: () => void;
  /** The checked item IDs, and with `onCheckedChange` the boxes (none on a phone). */
  checked: ReadonlySet<string>;
  onCheckedChange?: (checked: ReadonlySet<string>) => void;
  /** What the column heads take from the page. */
  heads: TableHeads;
}

/** The List view: the table of the found items, sorted, under the toolbar of the page; the columns are in its view button. */
export default function ItemsList({ state, onChange, found, itemId, held, onOpen, verbs, onNewItem, checked, onCheckedChange, heads }: ItemsListProps) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const live = connection === 'live';
  const loaded = useStoreLoaded();
  const navigate = useNavigate();
  const phone = useBreakpoint() === 'phone';
  const singleKeys = useSingleKeys();
  const config = useOrderConfig();
  const searching = state.search.trim() !== '';
  const rows = useMemo(() => orderRows(found, state.sort, searching, config), [found, state.sort, searching, config]);

  useReturnFocus(itemId, held);

  // The command palette, the `y` chord and the row menus act on the checked rows in the order of the list, as soon as they are
  // checked, before the bar's code is there.
  const selected = useMemo(() => rows.filter((row) => checked.has(row.id)), [rows, checked]);
  useEffect(() => shareChecked(selected), [selected]);

  const rowActions = useRowActions(all, verbs, (id) => onChange({ ...state, scope: id }), connection);
  const { openStep } = useContext(AppOverlaysContext);
  // The menu of one of several checked rows is theirs (D108); the palette finds them from the row that opened it.
  const checkedInMenu = (row: Row) => (selected.length > 1 && checked.has(row.id) ? selected.length : undefined);
  const actions = (row: Row) =>
    checkedInMenu(row)
      ? selectionActions(
          selected.map((entry) => entry.id),
          { step: openStep, copy: verbs.copy, connection }
        )
      : itemActions(row.id, {
          ...rowActions(row),
          // While rows are checked a click toggles a row, so the menu offers the way in.
          open: checked.size > 0 ? onOpen : undefined
        });

  const filtered = isFiltered(state);
  return (
    <ItemTable
      rows={rows}
      loading={!workflow.ready || !loaded}
      filtered={filtered}
      state={state}
      onStateChange={onChange}
      actions={actions}
      checkedInMenu={checkedInMenu}
      empty={
        filtered ? (
          <Suspense fallback={null}>
            <FoundNothing
              state={state}
              total={all.size}
              onChange={onChange}
              onSearchArchive={(text) =>
                void navigate({ to: '/archive', search: viewToSearch({ ...searchToView({}, phone), search: text, searchIn: state.searchIn }, phone, {}), state: { arrive: true } })
              }
            />
          </Suspense>
        ) : (
          <EmptyState
            message="No items yet"
            // While nothing can be written there is no way out to offer.
            actions={
              live && (
                <>
                  <Button appearance="primary" icon={Plus} onClick={onNewItem}>
                    New item
                  </Button>
                  {!phone && singleKeys && <Text variant="meta">or press n</Text>}
                </>
              )
            }
          />
        )
      }
      selected={itemId}
      onOpen={onOpen}
      checked={checked}
      onCheckedChange={onCheckedChange}
      heads={heads}
    />
  );
}
