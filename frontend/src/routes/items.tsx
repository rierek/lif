import { useNavigate, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { CircleQuestionMark, Plus } from 'lucide-react';
import { createElement, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemFilter } from '@/graphql/generated';
import type { Placement } from '@/graphql/writes/generated';
import type { ArchiveCount } from '@/routes/archive-view';
import type { ItemAsk } from '@/routes/item-action-flow';
import type { ItemDetailsProps } from '@/routes/item-details';
import ItemsList from '@/routes/items-list';
import type { BoardCount } from '@/routes/board-view';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { tagOptions } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { mergeOrder, statusColumnsOf, statusShown } from '@/lib/column-order';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { columnsOf, ViewMenu } from '@/components/find/view-menu';
import { GroupMenu } from '@/components/board/group-menu';
import { toTableView } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import type { DataViewState } from '@/components/data-view/data-view';
import { PageHeader } from '@/components/shell/page-header';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { LoadFailed } from '@/components/ui/load-failed';
import { SplitView } from '@/components/ui/split-view';
import { LoadingNote } from '@/components/ui/loading-note';
import { Stack } from '@/components/ui/stack';
import { AppOverlaysContext } from '@/lib/app-overlays';
import { blockingIds, useBlockedIds } from '@/lib/blocked';
import { copyItems } from '@/lib/copy';
import { closeOf, isNew, keepCopies, newId, release, reopens } from '@/lib/form-copy';
import { onEditRequest } from '@/lib/edit-request';
import { startWays, waysToWaves } from '@/lib/new-item';
import { placeMenuParts, setMenuParts } from '@/lib/menu-at';
import { preloadWhenIdle } from '@/lib/preload-when-idle';
import { lazyPart } from '@/lib/lazy-part';
import { liveStore } from '@/lib/live-store';
import { scopableIds } from '@/lib/scope';
import { useFound } from '@/lib/use-find';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { useSingleKeys } from '@/lib/single-keys';
import { docksBeside, sheetsFor, stackWidth } from '@/lib/sheet-stack';
import { ConnectionNote } from '@/components/connection-note';
import { useItemSheet } from '@/lib/use-item-sheet';
import { useNarrowArea, useWidthRem } from '@/lib/use-narrow';
import { readPage, searchToView, viewBase, viewToSearch, withPage, type ItemsView, type PageSettings, type ViewSearch } from '@/lib/view-url';
import { focusSearch } from '@/lib/focus-search';
import type { SearchPlace } from '@/lib/search-places';
import { focusMain } from '@/lib/use-return-focus';
import { useWorkflow } from '@/lib/workflow';
import { WRITES_OFF } from '@/lib/connection';
import { FLAT_ORDER } from '@/lib/order';

// The side sheet and its content, the Roadmap view, the dialogs of the item menus (Complete, Scrap, Delete with its
// Undo message) and the bulk bar (its menus, report and undo) stay out of the first load.
const BulkBar = lazyPart(() => import('@/components/bulk/bulk-bar').then((m) => m.BulkBar));
const ArchiveBar = lazyPart(() => import('@/components/bulk/archive-bar').then((m) => m.ArchiveBar));
const ItemActionFlow = lazyPart(() => import('@/routes/item-action-flow').then((m) => m.default));
const SavedViewHeader = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewHeader));
const ItemDetails = lazyPart(
  () => import('@/routes/item-details').then((m) => m.default),
  // In the drawer's place, with a way to try again and one out (beans-pxpk).
  ({ path, dock, onKeep }: ItemDetailsProps, again) => {
    const id = path.at(-1)!;
    return createElement(LoadFailed, { drawer: { title: liveStore.getSnapshot().rows.get(id)?.title ?? id, slot: dock, onRetry: again, onClose: () => onKeep(0) } });
  }
);
const ItemCreate = lazyPart(() => import('@/routes/item-create').then((m) => m.default));
const RoadmapView = lazyPart(() => import('@/routes/roadmap-view').then((m) => m.default));
const WavesView = lazyPart(() => import('@/routes/waves-view').then((m) => m.default));
const BoardView = lazyPart(() => import('@/routes/board-view').then((m) => m.default));
const ArchiveView = lazyPart(() => import('@/routes/archive-view').then((m) => m.default));
const ProblemsView = lazyPart(() => import('@/routes/problems-view').then((m) => m.default));
const StartView = lazyPart(() => import('@/routes/start-view').then((m) => m.default));
// What the entries of an item menu open: in place before the menu opens, so that a picked form or dialog takes the keys at once.
const placeItemParts = () => [startWays(), ItemActionFlow.place(), ItemDetails.place(), ItemCreate.place(), import('@/routes/item-details').then((m) => m.placeEditForm())];
setMenuParts(placeItemParts);
/** Start asks the server for what is ready, as `lif next` orders it. */
const READY: ItemFilter = { ready: true };

const NONE: ReadonlySet<string> = new Set();
const NO_GROUPS: readonly { value: string; label: string }[] = [];
/** Under this width in rem (a phone, a list beside the drawer below 1440) the title line leaves the words "New item" out, so that a long view name and its mark keep the room. */
const SHORT_TITLE_REM = 40;
/** The longest a reopened dialog waits for the sheet under it. A sheet that cannot load ends the wait at once, by its alert. */
const SHEET_WAIT_MS = 10_000;

// How the list is ordered while no sort key is set is `FLAT_ORDER`; a search in the list orders by relevance.
const ROADMAP_ORDER = 'roadmap order';
const ARCHIVE_ORDER = 'last changed first';
const NO_ARCHIVE: ArchiveCount = { rows: [], total: 0, all: new Map() };

/**
 * The items page: one header and one search, filter and sort bar over the same items in four views, List (the table with its
 * status sections), Roadmap (the tree by line), Board (one column per status) and Waves (the children of the scope by what blocks
 * what). The bar is the page's, so it stands while a view loads. The view and the settings of the views live in the URL beside the
 * data view (`lib/view-url.ts`); an open item shows in the side sheet.
 *
 * At `/archive` the same page shows the archived items: one list with its search, filters, sort and columns, and no view, scope or
 * "New item". At `/start` it shows Start (`start-view.tsx`): no toolbar, no saved view and no bulk bar. At `/problems` it shows the
 * findings of the integrity report in place of the items.
 */
export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as ViewSearch;
  const archive = useRouterState({ select: (s) => s.location.pathname.endsWith('/archive') });
  const problems = useRouterState({ select: (s) => s.location.pathname.endsWith('/problems') });
  // Neither has the views, the scope and the filters of the items.
  const elsewhere = archive || problems;
  const start = useRouterState({ select: (s) => s.location.pathname.endsWith('/start') });
  // The page area is the list and the side column together (the frame of the list): it says whether the drawer docks beside the list.
  const [area, setArea] = useState<HTMLElement | null>(null);
  const areaRem = useWidthRem(area?.parentElement ?? null);
  // The view and its saved view belong to `/items`: the archive is always the list, and Start and Problems have neither.
  const page = elsewhere || start ? { ...readPage(search), view: 'list' as const, saved: null } : readPage(search);
  // The open edit form: Edit in a row menu opens the item with it, the pencil of the drawer opens it.
  const [editing, setEditing] = useState<string | null>(null);
  // The list needs its width beside the drawer; the Roadmap, the Board and Waves have layouts of their own for a narrow column. An area
  // that is not drawn yet (0) does not say.
  const sheet = useItemSheet(areaRem === 0 ? null : page.view !== 'list' || docksBeside(areaRem), editing !== null);
  // A drawer that could not be loaded has no panel to leave: closing it gives the column back, and the next open loads anew.
  const closed = sheet.path.length === 0;
  useEffect(() => {
    if (!closed) return;
    const giveBack = () => {
      if (ItemDetails.retry()) sheet.drop();
    };
    giveBack();
    // Closed while it was still loading: the failure comes later.
    return ItemDetails.onFail(giveBack);
  }, [closed]);
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  // The columns follow the room of the list, not of the window: a docked drawer takes room from it.
  const narrow = useNarrowArea(area);
  // Two full drawers need room for both and a readable list.
  const sheets = sheetsFor(sheet.shown.length, areaRem);
  // The search places stay chosen while the page is open, also with no text; the address names them only with a text, and then it says them.
  const [places, setPlaces] = useState<SearchPlace[]>([]);
  const state = useMemo(() => {
    const view = searchToView(search, narrow);
    if (view.search === '') view.searchIn = places;
    // The Archive takes a scope ("Show them" of the Roadmap); Problems has none, and neither has Ready.
    return elsewhere ? { ...view, scope: archive ? view.scope : null, ready: false } : view;
  }, [search, narrow, elsewhere, archive, places]);
  if (state.search !== '' && state.searchIn.join() !== places.join()) setPlaces(state.searchIn);

  // The first keystroke of a search is one Back step (it returns to the view before); the rest of the typing replaces that entry.
  // Every other change is one Back step. The page settings, the open item and the form of a new one stay.
  // A view change drops the mark of the open: the entry below is no longer the page as it was.
  const change = useCallback(
    (next: DataViewState, replace = false) => {
      setPlaces(next.searchIn);
      // Other places without a text are no step of the history: the address says nothing of them.
      if (next.search === '' && next.searchIn.join() !== places.join()) return;
      return navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(next, narrow, prev), readPage(prev)), item: prev.item, new: prev.new, parent: prev.parent }), replace, state: () => ({}) });
    },
    [navigate, narrow, places]
  );
  // "Search titles…" of the Title head: the field opens and looks in titles alone. `false`: no field can take the focus.
  const searchTitles = () => {
    if (!focusSearch()) return false;
    void change({ ...state, searchIn: ['title'] });
    return true;
  };
  /** The plain list of Items, scoped to `scope`; with the open item unless `keep` is off. */
  const scopeList = (scope: string, keep = true) =>
    navigate({ to: '/items', search: (prev: ViewSearch) => ({ view: viewToSearch({ ...searchToView({}, narrow), scope }, narrow, {}).view, item: keep ? prev.item : undefined }) });
  // "Show only items in …" of the drawer. Where the drawer covers the list (not docked, or expanded) it closes, so the result is
  // seen: one Back step, to the item and the list as they were.
  const showOnly = (scope: string) => {
    const covered = !sheet.docks || sheet.expanded;
    // The archive, Start and Problems have no scope: scoping to an item opened there goes to the Items list. That list is new, so it takes
    // the focus itself where the drawer closed.
    if (elsewhere || start) return void scopeList(scope, !covered).then(() => covered && focusMain());
    if (!covered) return void change({ ...state, scope }, true);
    void navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch({ ...state, scope }, narrow, prev), readPage(prev)) }), state: () => ({}) });
  };

  // Switching the view is one Back step, with search, filters, sort, scope and the open item as they are. A setting replaces the
  // entry: it is no step of the view to go back to.
  const switchView = (view: ItemsView) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) });
  const setSettings = (next: Partial<PageSettings>) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), ...next }), replace: true });

  // The Archive, limited to `scope` where there is one, with the focus on its first row.
  const showArchived = (scope?: string) =>
    void navigate({ to: '/archive', search: scope === undefined ? {} : { view: viewToSearch({ ...searchToView({}, narrow), scope }, narrow, {}).view }, state: { arrive: true } });

  // "Show all in the list" of a board column is one step: the List with this status, newest first, the rest as it is.
  // Where the List has no room beside the drawer, the drawer would cover what was asked for: the open item closes with this step.
  const showAll = (status: string) => {
    const next: DataViewState = { ...state, facets: { ...state.facets, status: { include: [status], exclude: [] } }, sort: [{ id: 'updated', desc: true }] };
    navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(next, narrow, prev), { ...readPage(prev), view: 'list' }), item: docksBeside(areaRem) ? prev.item : undefined }), state: () => ({}) });
  };

  // Leaving or entering the Board can take the focused control with it ("Show all in the list", Back): the focus goes to what
  // opened. Waves takes care of its own. A view left before its focus arrived gives up.
  const shownView = useRef(page.view);
  useEffect(() => {
    const views = [shownView.current, page.view];
    shownView.current = page.view;
    if (views[0] !== views[1] && views.includes('board') && !views.includes('waves') && document.activeElement === document.body) return focusMain();
  }, [page.view]);

  const roadmap = page.view === 'roadmap';
  const board = page.view === 'board';
  const waves = page.view === 'waves';
  const list = page.view === 'list';
  // In Waves the scope is the root of the board, not a filter: the board says itself what an unknown root is. The board holds archived
  // children, so its search finds them too.
  const asked = useMemo(() => toItemFilter(waves ? { ...state, scope: null } : state), [state, waves]);
  const found = useFound(start ? READY : asked, waves || archive);
  // The toolbar counts what the view shows. The tree reports its own count (it drops the types the roadmap hides and, with Hide done,
  // the done work); until it has, or in List, the count is that of the search and filters.
  const [counted, setCounted] = useState<(RoadmapCount & { redundant?: number; group?: BoardCount['group']; lanes?: BoardCount['lanes'] }) | null>(null);
  // The archive counts its own store; until its view has reported, it holds nothing.
  const [archived, setArchived] = useState<ArchiveCount>(NO_ARCHIVE);
  const count = archive ? archived : (!list && counted) || { rows: found.rows, total: all.size };
  const blocked = useBlockedIds();
  const blocking = useMemo(() => blockingIds([...all.values()], (status) => workflow.status(status).archive), [all, workflow]);
  const tagged = archive ? archived.all : all;
  const columns = useMemo(() => findColumns(workflow, tagOptions(tagged.values()), { blocked, blocking }), [workflow, tagged, blocked, blocking]);
  const scopes = useMemo(
    () =>
      [...scopableIds(all.values())]
        .flatMap((id) => all.get(id) ?? [])
        .map((row) => ({ value: row.id, label: row.title }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [all]
  );
  const tableColumns = useMemo(() => itemTableColumns(workflow, NO_BLOCKED), [workflow]);
  // The columns of the Board: the statuses of the configuration and of the items, in the order of the view.
  const statusColumns = useMemo(() => statusColumnsOf(workflow, all.values(), page.statusOrder).statuses.map(({ name }) => ({ id: name, title: name })), [all, workflow, page.statusOrder.join('\n')]);

  // What "Columns" checks. Board: one column per status; a status the filter takes out cannot be checked.
  const { passes, shows } = statusShown(statusColumns.map((column) => column.id), state.facets.status, page.hiddenColumns);
  const boardColumns = columnsOf(
    statusColumns,
    shows,
    (id) => (passes.has(id) ? undefined : 'Hidden by the Status filter'),
    (id, on) => setSettings({ hiddenColumns: on ? page.hiddenColumns.filter((each) => each !== id) : [...page.hiddenColumns, id] }),
    page.hiddenColumns.length > 0 || page.statusOrder.length > 0 ? () => setSettings({ hiddenColumns: [], statusOrder: [] }) : undefined
  );
  // List and Archive: the columns of the table in the order of the view, some hidden by the width of the window until a person shows them.
  const base = viewBase(narrow).hidden;
  // Those the width of the window leaves out: while hidden they do not count in "5 of 7".
  const dropped = base.filter((id) => !viewBase(false).hidden.includes(id));
  const changed = page.columnOrder.length > 0 || state.hidden.length !== base.length || state.hidden.some((id) => !base.includes(id));
  // Order and choice in one step of the history.
  const resetColumns = () =>
    navigate({
      to: '.',
      search: (prev) => ({ ...withPage(viewToSearch({ ...state, hidden: [...base] }, narrow), { ...readPage(prev), columnOrder: [] }), item: prev.item }),
      replace: true
    });
  const tableChecks = columnsOf(
    mergeOrder(
      tableColumns.map((column) => column.id),
      page.columnOrder
    ).flatMap((id) => tableColumns.find((column) => column.id === id) ?? []),
    (id) => !state.hidden.includes(id),
    (id) => (!state.hidden.includes(id) && tableColumns.some((column) => column.id === id && column.keep) ? 'Title always shows.' : undefined),
    (id, on) => change({ ...state, hidden: on ? state.hidden.filter((each) => each !== id) : [...state.hidden, id] }),
    changed ? () => void resetColumns() : undefined,
    (id) => dropped.includes(id)
  );
  const viewColumns = list ? tableChecks : board ? boardColumns : undefined;
  // The tree reports how to fold it once it has loaded.
  const foldAll = roadmap ? counted?.foldAll : undefined;
  const viewActions = foldAll && [
    { label: 'Expand all', disabled: counted?.foldOff, run: () => foldAll(true) },
    { label: 'Collapse all', disabled: counted?.foldOff, run: () => foldAll(false) }
  ];
  // "5 of 7 columns" stands while a person has hidden a column.
  const tableHid = state.hidden.some((id) => !base.includes(id));
  const hid = list ? tableHid : board && statusColumns.some(({ id }) => page.hiddenColumns.includes(id));
  // The button of that name stays until its menu closes, even with every column back; the view button then takes its focus.
  const [countingOpen, setCountingOpen] = useState(false);
  const counting = !!hid || countingOpen;
  const wasCounting = useRef(counting);
  useEffect(() => {
    const was = wasCounting.current;
    wasCounting.current = counting;
    if (was && !counting) requestAnimationFrame(() => document.activeElement === document.body && document.querySelector<HTMLElement>('[data-view-button]')?.focus());
  }, [counting]);
  // Under 28rem `grid-row.tsx` lets the counts, the last of the progress columns, go: on a phone the switch would do nothing there.
  const countless = useNarrowArea(area, 28) && !sheet.desk;
  const viewOptions = waves
    ? [
        { label: 'Critical path', checked: page.path, onChange: (on: boolean) => setSettings({ path: on }) },
        // A list has no arrows to draw.
        ...(sheet.desk && (page.redundant || counted?.redundant)
          ? [{ label: `Redundant dependencies (${counted?.redundant ?? 0})`, checked: page.redundant, onChange: (on: boolean) => setSettings({ redundant: on }) }]
          : [])
      ]
    : roadmap
    ? [
        { label: 'Hide done', checked: page.hideDone, onChange: (on: boolean) => setSettings({ hideDone: on }) },
        { label: 'Fold completed runs', checked: page.fold, onChange: (on: boolean) => setSettings({ fold: on }) },
        ...(countless ? [] : [{ label: 'Progress', checked: page.progress, onChange: (on: boolean) => setSettings({ progress: on }) }])
      ]
    : board
    ? [{ label: 'Show containers', checked: page.containers, onChange: (on: boolean) => setSettings({ containers: on }) }]
    : undefined;

  // The checked rows of the List view (not on a phone). The bar drops the ones that left the view.
  const [checked, setChecked] = useState(NONE);
  // The bar outlives its rows while it has a result or an Undo to show: a change can move the checked rows out of the view.
  const [keepBar, setKeepBar] = useState(false);
  // The bulk bar lies over the toolbar, search field included.
  const barUp = (checked.size > 0 || keepBar) && sheet.desk;
  const tableHeads = {
    filter: { rows: count.rows, columns },
    order: page.columnOrder,
    onOrder: (columnOrder: readonly string[]) => void setSettings({ columnOrder }),
    onSearchTitles: searchTitles,
    searchTitlesOff: barUp ? 'Clear the selection first.' : undefined
  };
  // Opening another view starts with no row checked.
  const shownList = problems ? 'problems' : archive ? 'archive' : start ? 'start' : page.saved;
  const [opened, setOpened] = useState(shownList);
  if (opened !== shownList) {
    setOpened(shownList);
    setChecked(NONE);
  }

  // Complete, Scrap, Delete, Archive, Unarchive and the moves: a menu (a row's or the drawer's) asks; the lazy flow opens the dialog or
  // writes, and offers Undo after a delete or a move.
  const [ask, setAsk] = useState<ItemAsk | null>(null);
  // An "Archive all" the flow never took up ends here: another request replaced it, or the code of the flow did not load.
  const taken = useRef<ItemAsk | null>(null);
  useEffect(() => {
    const last = taken.current;
    taken.current = ask;
    if (last !== ask && last?.kind === 'archive' && !last.ran) last.onEnd?.(false);
  }, [ask]);
  useEffect(
    () =>
      ItemActionFlow.onFail(() => {
        const last = taken.current;
        if (last?.kind === 'archive' && !last.ran) last.onEnd?.(false);
      }),
    []
  );
  const { openHelp, preloadHelp, openStep } = useContext(AppOverlaysContext);
  // Ahead of the first menu too, so that it does not wait for them.
  useEffect(() => preloadWhenIdle(() => void placeMenuParts()), []);
  const asking = (kind: 'complete' | 'scrap' | 'delete') => (id: string, opener: HTMLElement | null, onEnd?: (done: boolean) => void) => setAsk({ kind, id, opener, onEnd });
  // Why an item takes no Complete, Scrap or move now (its conflict, its form with changes, a move on its way): its sheet and the flow say, the menus read it.
  const [offs, setOffs] = useState<ReadonlyMap<string, string>>(() => new Map());
  const reportOff = useCallback(
    (id: string, off: string | null) =>
      setOffs((prev) => {
        if ((prev.get(id) ?? null) === off) return prev;
        const next = new Map(prev);
        if (off) next.set(id, off);
        else next.delete(id);
        return next;
      }),
    []
  );
  // The ways to a new item: "New item" in the title line, "New child" in the menus. Off with the reason like the other writes. A short
  // title line (as wide as the list) shows it as "+".
  const router = useRouter();
  const connection = useConnectionState();
  const writesOff = connection === 'live' ? undefined : WRITES_OFF[connection];
  const newItem = (parent?: string) => void startWays().then((m) => m.startNewItem(router, parent));
  const short = useNarrowArea(area, SHORT_TITLE_REM);
  const singleKeys = useSingleKeys();
  const newButton = (
    <Button appearance="primary" icon={Plus} label="New item" aria-keyshortcuts={singleKeys ? 'n' : undefined} disabled={!!writesOff} title={writesOff ?? (short ? (singleKeys ? 'New item (n)' : 'New item') : undefined)} onClick={() => newItem()}>
      {!short && 'New item'}
    </Button>
  );
  const verbs = {
    copy: copyItems,
    waves: (id: string) => void waysToWaves().then((m) => m.showWaves(router, id)),
    roadmap: (id: string) => void import('@/lib/show-in-roadmap').then((m) => m.showInRoadmap(router, id, (status) => workflow.status(status).archive)),
    status: (id: string, opener: HTMLElement | null) => openStep('status', opener, id),
    complete: asking('complete'),
    scrap: asking('scrap'),
    remove: asking('delete'),
    archive: (id: string, opener: HTMLElement | null) => setAsk({ kind: 'archive', ids: [id], opener }),
    archiveAll: (ids: readonly string[], opener: HTMLElement | null, onEnd: (done: boolean) => void) => {
      // Flow code that did not load before is asked for anew, so this request hears of a second failure too.
      ItemActionFlow.retry();
      setAsk({ kind: 'archive', ids, opener, onEnd });
    },
    unarchive: (id: string, opener: HTMLElement | null, title?: string) => setAsk({ kind: 'unarchive', id, title, opener }),
    create: newItem,
    place: (id: string, position: Placement, opener: HTMLElement | null) => setAsk({ kind: 'place', id, position, opener }),
    unparent: (id: string, opener: HTMLElement | null) => setAsk({ kind: 'unparent', id, opener }),
    moveToParent: (id: string, opener: HTMLElement | null) => openStep('parent', opener, id),
    itemOff: (id: string) => offs.get(id)
  };
  // The edit form goes when the top step changes to another item (the drawer closes, another item opens).
  // Edit of another item waits until it is open: a form with changes may hold the navigation for its Discard question.
  const [editNext, setEditNext] = useState<string | null>(null);
  // Under the form of a new item no item is on top: an edit form there was left.
  const top = sheet.creating ? null : (sheet.path.at(-1) ?? null);
  const [lastTop, setLastTop] = useState(top);
  if (top !== lastTop) {
    setLastTop(top);
    setEditing(top !== null && (top === editNext || top === editing) ? top : null);
    setEditNext(null);
  }
  // A page that ended with an edit form, or a Complete or Scrap dialog, opens it again; the form of a new item is in the address itself.
  const loaded = useStoreLoaded();
  /** The copy of a Complete or Scrap dialog that opens once the sheet is there. */
  const [underSheet, setUnderSheet] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const id = sheet.creating ? newId(search.parent) : top !== null && all.has(top) ? top : null;
    const found = reopens(id, (item) => all.has(item));
    if (found === undefined || isNew(found)) return;
    if (closeOf(found) && sheet.path.length > 0) setUnderSheet(found);
    else openCopy(found);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps -- once, with the first rows
  /** `from`: the step of the sheet the item is listed in; the form then opens behind it. */
  const edit = (id: string, from?: number) => {
    if (id === top) return setEditing(id);
    setEditNext(id);
    const at = sheet.path.lastIndexOf(id);
    if (at >= 0) sheet.keep(at + 1);
    else if (from === undefined) sheet.open(id);
    else sheet.openFrom(id, from);
  };
  /** Opens what holds the text of the copy `id`: the Complete or Scrap dialog, else the edit form. */
  const openCopy = (id: string) => {
    const close = closeOf(id);
    if (!close) return edit(id);
    // A dialog that is open makes way: what was typed in it since the page last hid is stored first.
    keepCopies();
    setAsk({ kind: close.kind, id: close.item, opener: null });
  };
  const openLatest = useRef(openCopy);
  openLatest.current = openCopy;
  useEffect(() => onEditRequest((id) => openLatest.current(id)), []);
  // A sheet comes with its code. A dialog that opened before it would lie under it, and neither would take a press. A sheet whose
  // code does not arrive says so (an alert); `SHEET_WAIT_MS` ends a wait that neither ends.
  useEffect(() => {
    if (underSheet === null) return;
    const until = performance.now() + SHEET_WAIT_MS;
    let opened = false;
    let frame = requestAnimationFrame(function wait() {
      if (performance.now() < until && !document.querySelector('[data-sheet-title], [role="alert"]')) return void (frame = requestAnimationFrame(wait));
      opened = true;
      openLatest.current(underSheet);
    });
    return () => {
      cancelAnimationFrame(frame);
      // The page was left meanwhile: the notice offers the text again.
      if (!opened) release(underSheet);
    };
  }, [underSheet]);
  // With every step kept, a navigation was held and the person went on editing: what waited for it is over.
  const keep = (count: number) => {
    if (count >= sheet.path.length) setEditNext(null);
    sheet.keep(count);
  };

  return (
    <SplitView
      docked={sheet.docked}
      sideWidth={stackWidth(sheet.shown.length, sheets)}
      expanded={sheet.expanded}
      sideLabel="Item"
      sideHeight={sheet.room}
      mainRef={setArea}
      sideRef={sheet.setDock}
      main={
        <Stack gap={3}>
          {problems ? (
            <Suspense
              fallback={
                <Stack gap={3}>
                  <PageHeader title="Problems" keepTitle />
                  <LoadingNote what="the page" />
                </Stack>
              }
            >
              <ProblemsView sheet={sheet} ask={setAsk} onEdit={edit} />
            </Suspense>
          ) : (
          <>
          {/* A view's address names no list before the header is there: its name comes with it, never "Items" first. */}
          {archive || start ? (
            <PageHeader title={archive ? 'Archive' : 'Start'} keepTitle end={start ? newButton : undefined} />
          ) : (
            <Suspense fallback={<PageHeader title={page.saved ? '' : 'Items'} keepTitle end={newButton} />}>
              <SavedViewHeader narrow={narrow} end={newButton} />
            </Suspense>
          )}
          {!start && (
            <ItemToolbar
              ready={!archive}
              cover={
                barUp && (
                  <Suspense fallback={null}>
                    {archive ? (
                      <ArchiveBar checked={checked} onCheckedChange={setChecked} rows={archived.rows} onKeep={setKeepBar} />
                    ) : (
                      <BulkBar
                        view={page.saved}
                        checked={checked}
                        onCheckedChange={setChecked}
                        rows={found.rows}
                        hidden={!list}
                        onKeep={setKeepBar}
                        onOpenArchive={(id) => void navigate({ to: '/archive', state: { reveal: id } })}
                      />
                    )}
                  </Suspense>
                )
              }
              state={state}
              onChange={change}
              columns={columns}
              rows={count.rows}
              total={count.total}
              scopeLabel={state.scope === null ? undefined : (all.get(state.scope) ?? tagged.get(state.scope))?.title}
              scopes={archive ? undefined : scopes}
              rooted={waves}
              sortable={!board}
              unit={board ? 'card' : undefined}
              defaultOrder={archive ? ARCHIVE_ORDER : roadmap ? ROADMAP_ORDER : FLAT_ORDER}
              relevance={!roadmap && !board && state.search.trim() !== ''}
              pending={found.pending}
              error={found.error}
              // An ID set was answered before: the list still shows it under the refusal.
              kept={found.ids !== undefined}
              views={
                archive ? (
                  <ViewMenu columns={tableChecks} count={tableHid} />
                ) : (
                  <>
                    <ViewMenu view={{ value: page.view, onChange: switchView, offerWaves: state.scope !== null }} columns={viewColumns} options={viewOptions} actions={viewActions} />
                    {counting && viewColumns && <ViewMenu count columns={viewColumns} onOpenChange={setCountingOpen} />}
                    {board && (
                      // It stands at once, so the buttons before it do not move when the board has loaded.
                      <GroupMenu
                        group={counted?.group?.value ?? page.group ?? ''}
                        options={counted?.group?.options ?? NO_GROUPS}
                        // Another group has other lanes: the picked ones go.
                        onGroup={(value) => setSettings({ group: value || null, lanes: [] })}
                        lanes={counted?.lanes}
                        onPick={(lanes) => setSettings({ lanes })}
                        phone={!sheet.desk}
                      />
                    )}
                  </>
                )
              }
              help={<Button icon={CircleQuestionMark} label={singleKeys ? 'Keys and legend (?)' : 'Keys and legend'} aria-keyshortcuts={singleKeys ? '?' : undefined} onFocus={preloadHelp} onPointerEnter={preloadHelp} onClick={openHelp} />}
            />
          )}
          <ConnectionNote sections={start} />
          {start ? (
            <Suspense
              fallback={<LoadingNote what="the page" />}
            >
              <StartView
                found={found}
                itemId={sheet.itemId}
                held={sheet.held}
                onOpen={sheet.open}
                onClose={sheet.close}
                onNewItem={() => newItem()}
                onScope={(scope) => void scopeList(scope)}
                verbs={{ ...verbs, edit }}
              />
            </Suspense>
          ) : archive ? (
            <Suspense fallback={null}>
              <ArchiveView
                state={state}
                onChange={change}
                found={found.ids}
                itemId={sheet.itemId}
                held={sheet.held}
                onOpen={sheet.open}
                verbs={verbs}
                onCount={setArchived}
                checked={checked}
                onCheckedChange={sheet.desk ? setChecked : undefined}
                heads={tableHeads}
              />
            </Suspense>
          ) : waves ? (
            <Suspense fallback={null}>
              <WavesView
                state={state}
                onChange={change}
                found={found.ids}
                settings={page}
                onSettings={setSettings}
                itemId={sheet.itemId}
                held={sheet.held}
                onOpen={sheet.open}
                onClose={sheet.close}
                onCount={setCounted}
                onNewChild={newItem}
                newChildOff={writesOff}
              />
            </Suspense>
          ) : board ? (
            <Suspense
              fallback={<LoadingNote what="the board" />}
            >
              <BoardView
                state={state}
                onChange={change}
                found={found.rows}
                settings={page}
                onSettings={setSettings}
                itemId={sheet.itemId}
                held={sheet.held}
                onOpen={sheet.open}
                onClose={sheet.close}
                onCount={setCounted}
                onShowAll={showAll}
                onNewItem={() => newItem()}
                verbs={{ ...verbs, edit }}
              />
            </Suspense>
          ) : roadmap ? (
            // Only the tree loads on demand; the header and the bar above stand at once.
            <Suspense
              fallback={<LoadingNote what="the roadmap" />}
            >
              <RoadmapView
                state={state}
                onChange={change}
                found={found.rows}
                settings={page}
                onSettings={setSettings}
                itemId={sheet.itemId}
                onOpen={sheet.open}
                onClose={sheet.close}
                onCount={setCounted}
                onShowArchived={showArchived}
                onNewOfType={(type) => void startWays().then((m) => m.startNewItem(router, undefined, { type }))}
                filter={tableHeads.filter}
                verbs={{ ...verbs, edit }}
              />
            </Suspense>
          ) : (
            <ItemsList
              state={state}
              onChange={change}
              found={found.rows}
              itemId={sheet.itemId}
              held={sheet.held}
              onOpen={sheet.open}
              verbs={{ ...verbs, edit }}
              onNewItem={() => newItem()}
              checked={checked}
              onCheckedChange={sheet.desk ? setChecked : undefined}
              heads={tableHeads}
            />
          )}
          </>
          )}
          <Announce>{checked.size > 0 && `${checked.size} selected`}</Announce>
          {ask && (
            <Suspense fallback={null}>
              <ItemActionFlow ask={ask} path={sheet.path} onKeep={sheet.keep} onItemOff={reportOff} />
            </Suspense>
          )}
        </Stack>
      }
      side={
        sheet.creating ? (
          <Suspense fallback={null}>
            <ItemCreate
              sheet={sheet}
              state={state}
              page={page}
            />
          </Suspense>
        ) : sheet.shown.length > 0 && (
          <Suspense fallback={null}>
            <ItemDetails
              path={sheet.shown}
              sheets={sheets}
              open={sheet.path.length > 0 && (!sheet.docks || sheet.dock !== null)}
              docked={sheet.docks}
              dock={sheet.dock}
              expanded={sheet.expanded}
              onExpandedChange={sheet.setExpanded}
              onScope={showOnly}
              verbs={verbs}
              onEdit={edit}
              editing={editing}
              onEditingChange={(id) => (id === null ? setEditing(null) : edit(id))}
              onClose={sheet.close}
              onKeep={keep}
              onStep={sheet.openFrom}
              onClosed={sheet.onClosed}
              onItemOff={reportOff}
            />
          </Suspense>
        )
      }
    />
  );
}
