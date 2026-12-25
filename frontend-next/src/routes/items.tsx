import { useNavigate, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { CircleQuestionMark, Plus } from 'lucide-react';
import { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ArchiveCount } from '@/routes/archive-view';
import type { ItemAsk } from '@/routes/item-action-flow';
import ItemsList from '@/routes/items-list';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { tagOptions } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { ViewSettingsMenu } from '@/components/find/view-settings-menu';
import { ViewSwitcher } from '@/components/find/view-switcher';
import { toTableView } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import type { DataViewState } from '@/components/data-view/data-view';
import { PageHeader } from '@/components/shell/page-header';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { AppOverlaysContext } from '@/lib/app-overlays';
import { blockingIds, useBlockedIds } from '@/lib/blocked';
import { copyItems } from '@/lib/copy';
import { onEditRequest } from '@/lib/edit-request';
import { startWays, waysToWaves } from '@/lib/new-item';
import { lazyPart } from '@/lib/lazy-part';
import { scopableIds } from '@/lib/scope';
import { useFound } from '@/lib/use-find';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { sheetsFor, stackWidth } from '@/lib/sheet-stack';
import { useItemSheet } from '@/lib/use-item-sheet';
import { useNarrowArea, useWidthRem } from '@/lib/use-narrow';
import { readPage, searchToView, viewToSearch, withPage, type ItemsView, type PageSettings, type ViewSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import { WRITES_OFF } from '@/lib/connection';

// The side sheet and its content, the Roadmap view, the dialogs of the item menus (Complete, Scrap, Delete with its
// Undo message) and the bulk bar (its menus, report and undo) stay out of the first load.
const BulkBar = lazyPart(() => import('@/components/bulk/bulk-bar').then((m) => m.BulkBar));
const ArchiveBar = lazyPart(() => import('@/components/bulk/archive-bar').then((m) => m.ArchiveBar));
const ItemActionFlow = lazyPart(() => import('@/routes/item-action-flow').then((m) => m.default));
const SavedViewHeader = lazyPart(() => import('@/components/saved-views').then((m) => m.SavedViewHeader));
const ItemDetails = lazyPart(() => import('@/routes/item-details').then((m) => m.default));
const ItemCreate = lazyPart(() => import('@/routes/item-create').then((m) => m.default));
const RoadmapView = lazyPart(() => import('@/routes/roadmap-view').then((m) => m.default));
const WavesView = lazyPart(() => import('@/routes/waves-view').then((m) => m.default));
const ArchiveView = lazyPart(() => import('@/routes/archive-view').then((m) => m.default));

const NONE: ReadonlySet<string> = new Set();
/** Under this width in rem (a phone, a list beside the drawer below 1440) the title line has no room for the words "New item" beside a changed view. */
const SHORT_TITLE_REM = 40;

// How the list is ordered while no sort key is set (`orderRows`, the roadmap's own order); a search in the list orders by relevance.
const LIST_ORDER = 'status, manual order, priority, type, title';
const ROADMAP_ORDER = 'roadmap order';
const ARCHIVE_ORDER = 'last changed first';
const NO_ARCHIVE: ArchiveCount = { rows: [], total: 0, all: new Map() };

/**
 * The items page: one header and one search, filter and sort bar over the same items in three views, List (the table with its
 * status sections), Roadmap (the tree by line) and Waves (the children of the scope by what blocks what). The bar is the page's, so it stands while a view loads. The view and the
 * settings of the views live in the URL beside the data view (`lib/view-url.ts`); an open item shows in the side sheet.
 *
 * At `/archive` the same page shows the archived items: one list with its search, filters, sort and columns, and no view, scope or
 * "New item".
 */
export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as ViewSearch;
  const archive = useRouterState({ select: (s) => s.location.pathname.endsWith('/archive') });
  const sheet = useItemSheet();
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
  const [area, setArea] = useState<HTMLElement | null>(null);
  const narrow = useNarrowArea(area);
  // The page area is the list and the side column together (the frame of the list): two full drawers need room for both and a readable list.
  const sheets = sheetsFor(sheet.shown.length, useWidthRem(area?.parentElement ?? null));
  const state = useMemo(() => {
    const view = searchToView(search, narrow);
    return archive ? { ...view, scope: null, ready: false } : view;
  }, [search, narrow, archive]);
  // The view and its saved view belong to `/items`: the archive is always the list.
  const page = archive ? { ...readPage(search), view: 'list' as const, saved: undefined } : readPage(search);

  // The first keystroke of a search is one Back step (it returns to the view before); the rest of the typing replaces that entry.
  // Every other change is one Back step. The page settings, the open item and the form of a new one stay.
  // A view change drops the mark of the open: the entry below is no longer the page as it was.
  const change = useCallback(
    (next: DataViewState, replace = false) =>
      navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(next, narrow, prev), readPage(prev)), item: prev.item, new: prev.new, parent: prev.parent }), replace, state: () => ({}) }),
    [navigate, narrow]
  );
  // Switching the view is one Back step, with search, filters, sort, scope and the open item as they are. A setting replaces the
  // entry: it is no step of the view to go back to.
  const switchView = (view: ItemsView) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) });
  const setSettings = (next: Partial<PageSettings>) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), ...next }), replace: true });

  const roadmap = page.view === 'roadmap';
  const waves = page.view === 'waves';
  // In Waves the scope is the root of the board, not a filter: the board says itself what an unknown root is. The board holds archived
  // children, so its search finds them too.
  const found = useFound(useMemo(() => toItemFilter(waves ? { ...state, scope: null } : state), [state, waves]), waves || archive);
  // The toolbar counts what the view shows. The tree reports its own count (it drops the types the roadmap hides and, with Hide done,
  // the done work); until it has, or in List, the count is that of the search and filters.
  const [counted, setCounted] = useState<(RoadmapCount & { redundant?: number }) | null>(null);
  // The archive counts its own store; until its view has reported, it holds nothing.
  const [archived, setArchived] = useState<ArchiveCount>(NO_ARCHIVE);
  const count = archive ? archived : ((roadmap || waves) && counted) || { rows: found.rows, total: all.size };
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

  // The checked rows of the List view (not on a phone). The bar drops the ones that left the view.
  const [checked, setChecked] = useState(NONE);
  // The bar outlives its rows while it has a result or an Undo to show: a change can move the checked rows out of the view.
  const [keepBar, setKeepBar] = useState(false);
  // Opening another view starts with no row checked.
  const shownList = archive ? 'archive' : page.saved;
  const [opened, setOpened] = useState(shownList);
  if (opened !== shownList) {
    setOpened(shownList);
    setChecked(NONE);
  }

  // Complete, Scrap, Delete, Archive and Unarchive: a menu (a row's or the drawer's) asks; the lazy flow opens the dialog or writes,
  // and offers Undo after a delete or a move.
  const [ask, setAsk] = useState<ItemAsk | null>(null);
  const asking = (kind: 'complete' | 'scrap' | 'delete') => (id: string, opener: HTMLElement | null) => setAsk({ kind, id, opener });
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
  const newButton = (
    <Button appearance="primary" icon={Plus} label="New item" aria-keyshortcuts="n" disabled={!!writesOff} title={writesOff ?? (short ? 'New item (n)' : undefined)} onClick={() => newItem()}>
      {!short && 'New item'}
    </Button>
  );
  const verbs = {
    copy: copyItems,
    waves: (id: string) => void waysToWaves().then((m) => m.showWaves(router, id)),
    complete: asking('complete'),
    scrap: asking('scrap'),
    remove: asking('delete'),
    archive: (id: string, opener: HTMLElement | null) => setAsk({ kind: 'archive', ids: [id], opener }),
    unarchive: (id: string, opener: HTMLElement | null, title?: string) => setAsk({ kind: 'unarchive', id, title, opener }),
    create: newItem,
    itemOff: (id: string) => offs.get(id)
  };
  // The open edit form: Edit in a row menu opens the item with it, the pencil of the drawer opens it. It goes when the top step changes to
  // another item (the drawer closes, another item opens).
  // Edit of another item waits until it is open: a form with changes may hold the navigation for its Discard question.
  const [editing, setEditing] = useState<string | null>(null);
  const [editNext, setEditNext] = useState<string | null>(null);
  // Under the form of a new item no item is on top: an edit form there was left.
  const top = sheet.creating ? null : (sheet.path.at(-1) ?? null);
  const [lastTop, setLastTop] = useState(top);
  if (top !== lastTop) {
    setLastTop(top);
    setEditing(top !== null && (top === editNext || top === editing) ? top : null);
    setEditNext(null);
  }
  const edit = (id: string) => {
    if (id === top) return setEditing(id);
    setEditNext(id);
    const at = sheet.path.lastIndexOf(id);
    if (at >= 0) sheet.keep(at + 1);
    else sheet.open(id);
  };
  const editLatest = useRef(edit);
  editLatest.current = edit;
  useEffect(() => onEditRequest((id) => editLatest.current(id)), []);
  // With every step kept, a navigation was held and the person went on editing: what waited for it is over.
  const keep = (count: number) => {
    if (count >= sheet.path.length) setEditNext(null);
    sheet.keep(count);
  };

  const { openHelp, preloadHelp } = useContext(AppOverlaysContext);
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
          {/* A view's address names no list before the header is there: its name comes with it, never "Items" first. */}
          {archive ? (
            <PageHeader title="Archive" keepTitle />
          ) : (
            <Suspense fallback={<PageHeader title={page.saved ? '' : 'Items'} keepTitle end={newButton} />}>
              <SavedViewHeader narrow={narrow} end={newButton} />
            </Suspense>
          )}
          <ItemToolbar
            ready={!archive}
            cover={
              (checked.size > 0 || keepBar) &&
              sheet.desk && (
                <Suspense fallback={null}>
                  {archive ? (
                    <ArchiveBar checked={checked} onCheckedChange={setChecked} rows={archived.rows} onKeep={setKeepBar} />
                  ) : (
                    <BulkBar
                      view={page.saved}
                      checked={checked}
                      onCheckedChange={setChecked}
                      rows={found.rows}
                      hidden={roadmap || waves}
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
            scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
            scopes={archive ? undefined : scopes}
            rooted={waves}
            defaultOrder={archive ? ARCHIVE_ORDER : roadmap ? ROADMAP_ORDER : LIST_ORDER}
            relevance={!roadmap && state.search.trim() !== ''}
            error={found.error}
            views={!archive && <ViewSwitcher value={page.view} onValueChange={switchView} offerWaves={state.scope !== null} />}
            settings={
              <ViewSettingsMenu
                columns={roadmap || waves ? undefined : { columns: tableColumns, view: toTableView(state), onView: (view) => change({ ...state, hidden: view.hidden }) }}
                options={
                  waves
                    ? [
                        { label: 'Critical path', checked: page.path, onChange: (on) => setSettings({ path: on }) },
                        // A list has no arrows to draw.
                        ...(sheet.desk && (page.redundant || counted?.redundant)
                          ? [{ label: `Redundant dependencies (${counted?.redundant ?? 0})`, checked: page.redundant, onChange: (on: boolean) => setSettings({ redundant: on }) }]
                          : [])
                      ]
                    : roadmap
                    ? [
                        { label: 'Hide done', checked: page.hideDone, onChange: (on) => setSettings({ hideDone: on }) },
                        { label: 'Fold completed runs', checked: page.fold, onChange: (on) => setSettings({ fold: on }) },
                        { label: 'Progress', checked: page.progress, onChange: (on) => setSettings({ progress: on }) }
                      ]
                    : undefined
                }
              />
            }
            help={<Button icon={CircleQuestionMark} label="Help (?)" aria-keyshortcuts="?" onFocus={preloadHelp} onPointerEnter={preloadHelp} onClick={openHelp} />}
          />
          {archive ? (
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
          ) : roadmap ? (
            // Only the tree loads on demand; the header and the bar above stand at once.
            <Suspense
              fallback={
                <Text variant="body" role="status">
                  Loading
                </Text>
              }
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
            />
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
              view={page.view}
            />
          </Suspense>
        ) : sheet.shown.length > 0 && (
          <Suspense fallback={null}>
            <ItemDetails
              path={sheet.shown}
              sheets={sheets}
              open={sheet.path.length > 0 && (!sheet.desk || sheet.dock !== null)}
              docked={sheet.desk}
              dock={sheet.dock}
              expanded={sheet.expanded}
              onExpandedChange={sheet.setExpanded}
              // The archive has no scope: scoping to an item opened there goes to the Items list.
            onScope={(scope) =>
              archive
                ? void navigate({ to: '/items', search: (prev) => ({ view: viewToSearch({ ...searchToView({}, narrow), scope }, narrow, {}).view, item: prev.item }) })
                : change({ ...state, scope }, true)
            }
              verbs={verbs}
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
