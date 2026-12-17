import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { toItemFilter } from '@/components/find/item-filter';
import { FindBar } from '@/components/find/find-bar';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { DataTableColumnsMenu } from '@/components/data-table/data-table';
import { toTableView } from '@/components/data-view/data-view';
import { checkedRows, pruneChecked } from '@/components/bulk/bulk-model';
import { TrashUndo } from '@/components/trash/trash-undo';
import { ItemsTable, itemsColumns, statusElsewhere } from '@/components/items-table/items-table';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import type { DataViewState } from '@/components/data-view/data-view';
import { closeStep, OPENED_HERE } from '@/lib/history';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useDesk } from '@/lib/use-desk';
import { useNarrowArea } from '@/lib/use-narrow';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { cn } from '@/lib/utils';

// The drawer and its content stay out of the first load, and so does the bulk bar (its menus).
const BulkBar = lazy(() => import('@/components/bulk/bulk-bar').then((m) => ({ default: m.BulkBar })));
const ItemDrawer = lazy(() => import('@/routes/item-drawer'));

const NONE: ReadonlySet<string> = new Set();
const TABLE = '[role="grid"][aria-label="Items"]';

/** Where the focus goes when nothing in the list names a row: the grid's tab stop, else the table, else (no grid is drawn) the search box. */
function listStop(): HTMLElement | null {
  const table = document.querySelector<HTMLElement>(TABLE);
  const stop = table?.querySelector<HTMLElement>('tr[tabindex="0"]');
  if (stop) return stop;
  if (table) {
    table.tabIndex = -1; // a table takes the focus only by script
    return table;
  }
  return document.querySelector<HTMLElement>('input[aria-label="Search items"]');
}

export function ItemsPage() {
  const navigate = useNavigate();
  const { history } = useRouter();
  const search = useSearch({ from: '/items' });
  const itemId = search.item ?? null;
  const desk = useDesk();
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

  // The checked rows, on the desk only. The table keeps the keys of rows that left the view; the page drops them, so the bar counts what the list shows.
  const [checked, setChecked] = useState<ReadonlySet<string>>(NONE);
  // The bar outlives its rows while it has a result or an Undo to show: a change can move the checked rows out of the view.
  const [keepBar, setKeepBar] = useState(false);
  const barOpen = checked.size > 0 || keepBar;
  const barWasOpen = useRef(false);
  useEffect(() => {
    // The bar and the button that closed it are gone: the focus is on the page, so it goes to the list.
    if (barWasOpen.current && !barOpen && document.activeElement === document.body) listStop()?.focus();
    barWasOpen.current = barOpen;
  }, [barOpen]);
  const shownChecked = desk ? pruneChecked(checked, rows) : NONE;
  if (shownChecked !== checked) setChecked(shownChecked);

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

  // At close the focus returns to the row of the item that was open, looked up by the id in its title cell (the row is no longer
  // selected, and a virtual list may have dropped the node). A row that is not rendered (scrolled away, filtered out, no such item)
  // gives the focus to the list stop. A list hidden by the expanded drawer takes no focus: it waits for
  // the end of the exit.
  const openId = useRef<string | null>(null);
  const left = useRef<string | null>(null);
  const focusLater = useRef(false);
  const returnFocus = () => {
    const table = document.querySelector<HTMLElement>(TABLE);
    const mark = left.current ? table?.querySelector(`[data-id="${CSS.escape(left.current)}"]`) : null;
    const target = mark?.closest<HTMLElement>('tr') ?? listStop();
    target?.focus();
    focusLater.current = !!target && document.activeElement !== target;
  };
  useEffect(() => {
    closing.current = false;
    if (!itemId && openId.current) {
      left.current = openId.current;
      returnFocus();
    }
    openId.current = itemId;
  }, [itemId]);
  useEffect(() => {
    if (!held && focusLater.current) returnFocus();
  }, [held]);

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const tableColumns = useMemo(() => itemsColumns(workflow), [workflow]);
  const scopable = useMemo(() => {
    const parents = new Set<string>();
    for (const row of all.values()) if (row.parentId) parents.add(row.parentId);
    return parents;
  }, [all]);

  const filtered = isFiltered(state);
  const status = statusElsewhere(state, filtered, narrow);
  const docked = desk && held;
  return (
    <div className={docked ? cn('grid items-start', expanded ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_28rem] gap-4') : undefined}>
      {/* Expanded, the list gives up its room but keeps its width and scroll; hidden, it leaves the tab order and the accessibility tree. */}
      <div ref={setArea} className={cn('min-w-0', docked && expanded && 'invisible h-0 overflow-hidden')}>
        <FindBar
          state={state}
          onChange={change}
          columns={columns}
          rows={found.rows}
          total={all.size}
          scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
          error={found.error}
          after={<DataTableColumnsMenu columns={tableColumns} view={toTableView(state)} elsewhere={status ? { status } : undefined} onView={(view) => change({ ...state, hidden: view.hidden })} />}
        />
        {barOpen && (
          <Suspense fallback={null}>
            <BulkBar
              rows={checkedRows(checked, rows)}
              onClear={() => {
                setChecked(NONE);
                setKeepBar(false);
              }}
              onKeep={setKeepBar}
            />
          </Suspense>
        )}
        <ItemsTable
          rows={rows}
          columns={tableColumns}
          loading={!workflow.ready || (all.size === 0 && !live)}
          filtered={filtered}
          state={state}
          onStateChange={change}
          scopable={scopable}
          onScope={(id) => change({ ...state, scope: id })}
          empty={
            filtered ? (
              <FoundNothing state={state} total={all.size} onChange={change} />
            ) : (
              <p className="p-4 text-text-muted">
                No items yet. Create one with <code className="font-mono">lif create</code>.
              </p>
            )
          }
          selected={itemId}
          onOpen={openItem}
          checked={desk ? checked : undefined}
          onCheckedChange={desk ? setChecked : undefined}
          narrow={narrow}
        />
      </div>
      {docked && (
        <aside ref={setDock} aria-label="Item" className="min-w-0" style={room ? ({ '--dock-h': room } as CSSProperties) : undefined} />
      )}
      {shown !== null && (
        <Suspense fallback={null}>
          <ItemDrawer
            id={shown}
            open={itemId !== null && (!desk || dock !== null)}
            desk={desk}
            dock={dock}
            expanded={expanded}
            onExpandedChange={setExpanded}
            onScope={scopeTo}
            onClose={closeItem}
            onClosed={() => setHeld(false)}
          />
        </Suspense>
      )}
      <TrashUndo />
    </div>
  );
}
