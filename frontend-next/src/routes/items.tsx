import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { DataTableColumnsMenu } from '@/components/data-table/data-table';
import { toTableView } from '@/components/data-view/data-view';
import { itemTableColumns } from '@/components/items-table/columns';
import { ItemTable } from '@/components/items-table/item-table';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import type { DataViewState } from '@/components/data-view/data-view';
import { PageHeader } from '@/components/shell/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { useBreakpoint } from '@/lib/breakpoints';
import { closeStep, OPENED_HERE } from '@/lib/history';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useNarrowArea } from '@/lib/use-narrow';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

// The side sheet and its content stay out of the first load.
const ItemDetails = lazy(() => import('@/routes/item-details'));

export function ItemsPage() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const search = useSearch({ from: '/items' });
  const itemId = search.item ?? null;
  // From a tablet up the side sheet docks beside the list; on a phone it is modal.
  const desk = useBreakpoint() !== 'phone';
  const [dock, setDock] = useState<HTMLElement | null>(null);
  // The docked panel fills the column down to the end of the main area, so its bottom edge is on screen.
  const room = useRoomBelow(dock);
  const [expanded, setExpanded] = useState(false);
  // The drawer loads on the first open and stays mounted after it; its content keeps the last item while the panel leaves.
  const [shown, setShown] = useState(itemId);
  if (itemId !== null && itemId !== shown) setShown(itemId);
  // The column stays until the panel has left, so the drawer is not moved out of it (and re-mounted as a modal) while it exits.
  const [held, setHeld] = useState(itemId !== null);
  if (itemId !== null && !held) setHeld(true);
  // The columns follow the room of the list, not of the window: a docked drawer takes room from it.
  const [area, setArea] = useState<HTMLElement | null>(null);
  const narrow = useNarrowArea(area);
  const state = useMemo(() => searchToView(search, narrow), [search, narrow]);
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const live = useConnectionState() === 'live';

  const filter = useMemo(() => toItemFilter(state), [state]);
  const found = useFound(filter);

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
  const rows = useMemo(() => orderRows(found.rows, state.sort, searching, config), [found.rows, state.sort, searching, config]);

  // The first keystroke of a search is one Back step (it returns to the view before); the rest of the typing replaces that entry.
  // Every other change is one Back step.
  // A view change keeps the open item. It also drops the mark of the open: the entry below is no longer the page as it was.
  const change = useCallback(
    (next: DataViewState, replace = false) =>
      navigate({ to: '.', search: (prev) => ({ ...viewToSearch(next, narrow, prev), item: prev.item }), replace, state: () => ({}) }),
    [navigate, narrow]
  );
  const scopeTo = useCallback((scope: string) => change({ ...state, scope }, true), [change, state]);

  // Opening from the closed state pushes an entry (marked); switching replaces it, so one Back closes however many items were read.
  const openItem = (id: string) =>
    navigate({ to: '.', search: (prev) => ({ ...prev, item: id }), ...(itemId ? { replace: true, state: true as const } : { state: OPENED_HERE }) });
  // Close undoes the open: back one step when the open added the entry, else a replace. `back()` is asynchronous and `item`
  // stays until it lands, so a second close before that must not go back again.
  const closing = useRef(false);
  const closeItem = () => {
    if (!itemId || closing.current) return;
    if (closeStep(history) === 'back') {
      closing.current = true;
      history.back();
    } else navigate({ to: '.', search: (prev) => ({ ...prev, item: undefined }), replace: true, state: true });
  };

  useEffect(() => {
    closing.current = false;
  }, [itemId]);
  useReturnFocus(itemId, held);

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const tableColumns = useMemo(() => itemTableColumns(workflow), [workflow]);
  const scopable = useMemo(() => {
    const parents = new Set<string>();
    for (const row of all.values()) if (row.parentId) parents.add(row.parentId);
    return parents;
  }, [all]);

  const filtered = isFiltered(state);
  const docked = desk && held;
  return (
    <SplitView
      docked={docked}
      expanded={expanded}
      sideLabel="Item"
      sideHeight={room}
      mainRef={setArea}
      sideRef={setDock}
      main={
        <Stack gap={3}>
          <PageHeader title="Items" />
          <ItemToolbar
            state={state}
            onChange={change}
            columns={columns}
            rows={found.rows}
            total={all.size}
            scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
            error={found.error}
            after={<DataTableColumnsMenu columns={tableColumns} view={toTableView(state)} onView={(view) => change({ ...state, hidden: view.hidden })} />}
          />
          <ItemTable
            rows={rows}
            loading={!workflow.ready || (all.size === 0 && !live)}
            filtered={filtered}
            state={state}
            onStateChange={change}
            scopable={scopable}
            onScope={(id) => change({ ...state, scope: id })}
            empty={
              filtered ? (
                <FoundNothing state={state} onChange={change} />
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
            onOpen={openItem}
          />
        </Stack>
      }
      side={
        shown !== null && (
          <Suspense fallback={null}>
            <ItemDetails
              id={shown}
              open={itemId !== null && (!desk || dock !== null)}
              docked={desk}
              dock={dock}
              expanded={expanded}
              onExpandedChange={setExpanded}
              onScope={scopeTo}
              onClose={closeItem}
              onClosed={() => setHeld(false)}
            />
          </Suspense>
        )
      }
    />
  );
}
