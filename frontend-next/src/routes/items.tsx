import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { FacetBar, type FacetField } from '@/components/facets/facet-bar';
import { isFiltered, tagOptions } from '@/components/facets/facet-state';
import { toItemFilter } from '@/components/facets/item-filter';
import { FoundNothing, SearchBox } from '@/components/facets/search-box';
import { SortControl } from '@/components/facets/sort-control';
import { ItemsTable } from '@/components/items-table/items-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { closeStep, OPENED_HERE } from '@/lib/history';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useDesk } from '@/lib/use-desk';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { cn } from '@/lib/utils';

// The drawer and its content stay out of the first load.
const ItemDrawer = lazy(() => import('@/routes/item-drawer'));

const TABLE = '[role="grid"][aria-label="Items"]';
export function ItemsPage() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const search = useSearch({ from: '/items' });
  const itemId = search.item ?? null;
  const desk = useDesk();
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  // The drawer loads on the first open and stays mounted after it; its content keeps the last item while the panel leaves.
  const mounted = useRef(false);
  const shown = useRef(itemId);
  mounted.current ||= itemId !== null;
  if (itemId !== null) shown.current = itemId;
  const state = useMemo(() => searchToView(search), [search]);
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
  const change = (next: DataViewState, replace = false) =>
    navigate({ to: '.', search: (prev) => ({ ...viewToSearch(next), item: prev.item }), replace, state: () => ({}) });

  // Opening from the closed state pushes an entry (marked); switching replaces it, so one Back closes however many items were read.
  const openItem = (id: string) =>
    navigate({ to: '.', search: (prev) => ({ ...prev, item: id }), ...(itemId ? { replace: true, state: true as const } : { state: OPENED_HERE }) });
  // Close undoes the open: back one step when the open added the entry, else a replace.
  const closeItem = () => {
    if (!itemId) return;
    if (closeStep(history) === 'back') history.back();
    else navigate({ to: '.', search: (prev) => ({ ...prev, item: undefined }), replace: true, state: true });
  };

  // The row of the open item, kept to return the focus to it at close (the row is no longer selected then).
  const row = useRef<Element | null>(null);
  const openId = useRef<string | null>(null);
  useEffect(() => {
    if (itemId) {
      row.current = document.querySelector(`${TABLE} tr[aria-selected="true"]`);
    } else if (openId.current) {
      const table = document.querySelector<HTMLElement>(TABLE);
      const target = row.current?.isConnected ? row.current : (table?.querySelector('tr[tabindex="0"]') ?? table);
      (target as HTMLElement | null)?.focus();
    }
    openId.current = itemId;
  }, [itemId]);

  const fields = useMemo<FacetField[]>(
    () => [
      { id: 'status', title: 'Status', options: workflow.statuses.map((e) => e.name) },
      { id: 'type', title: 'Type', options: workflow.types.map((e) => e.name) },
      { id: 'priority', title: 'Priority', options: workflow.priorities.map((e) => e.name), none: workflow.defaults.priority },
      { id: 'tags', title: 'Tags', options: tagOptions(all.values()) }
    ],
    [workflow, all]
  );
  const scopable = useMemo(() => {
    const parents = new Set<string>();
    for (const row of all.values()) if (row.parentId) parents.add(row.parentId);
    return parents;
  }, [all]);

  const filtered = isFiltered(state);
  const docked = desk && itemId !== null;
  return (
    <div className={docked ? cn('grid items-start gap-4', expanded ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_28rem]') : undefined}>
      {/* Expanded, the list gives up its room but keeps its width and scroll; hidden, it leaves the tab order and the accessibility tree. */}
      <div className={cn('min-w-0', docked && expanded && 'invisible h-0 overflow-hidden')}>
      <div className="mb-3 grid gap-2">
        <SearchBox value={state.search} onChange={(text) => change({ ...state, search: text }, state.search !== '')} error={found.error} />
        <FacetBar
          state={state}
          onChange={change}
          fields={fields}
          rows={found.rows}
          total={all.size}
          shown={found.rows.length}
          scopeLabel={state.scope === null ? undefined : (all.get(state.scope)?.title ?? state.scope)}
        />
        <SortControl state={state} onChange={change} />
      </div>
      <ItemsTable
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
            <p className="p-4 text-text-muted">
              No items yet. Create one with <code className="font-mono">lif create</code>.
            </p>
          )
        }
        selected={itemId}
        onOpen={openItem}
      />
      </div>
      {docked && <aside ref={setDock} aria-label="Item" className="min-w-0" />}
      {mounted.current && shown.current !== null && (
        <Suspense fallback={null}>
          <ItemDrawer
            id={shown.current}
            open={itemId !== null && (!desk || dock !== null)}
            dock={desk ? dock : null}
            expanded={expanded}
            onExpandedChange={setExpanded}
            onClose={closeItem}
          />
        </Suspense>
      )}
    </div>
  );
}
