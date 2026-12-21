import { useNavigate, useSearch } from '@tanstack/react-router';
import { CircleQuestionMark } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Button } from '@/components/ui/button';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { blockingIds, useBlockedIds } from '@/lib/blocked';
import { scopableIds } from '@/lib/scope';
import { useFound } from '@/lib/use-find';
import { useSnapshot } from '@/lib/use-items';
import { sheetsFor, stackWidth } from '@/lib/sheet-stack';
import { useItemSheet } from '@/lib/use-item-sheet';
import { focusList } from '@/lib/use-return-focus';
import { useNarrowArea, useWidthRem } from '@/lib/use-narrow';
import { readPage, searchToView, viewToSearch, withPage, type ItemsView, type PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

// The side sheet and its content, the help dialog, the Roadmap view and the delete dialog with its Undo message stay out of the first load.
const loadTrashNotice = () => import('@/components/trash/trash-notice');
const ItemDeleteDialog = lazy(() => import('@/components/item-detail/item-delete-dialog').then((m) => ({ default: m.ItemDeleteDialog })));
const TrashNotice = lazy(() => loadTrashNotice().then((m) => ({ default: m.TrashNotice })));
const loadHelp = () => import('@/components/shell/help-dialog');
const HelpDialog = lazy(() => loadHelp().then((m) => ({ default: m.HelpDialog })));
const ItemDetails = lazy(() => import('@/routes/item-details'));
const RoadmapView = lazy(() => import('@/routes/roadmap-view'));

// The order while no sort key is set: the list gives a search its relevance (`orderRows`); the roadmap keeps its own order.
const LIST_ORDER = { name: 'Default', note: 'Default order: by status, then manual order, priority, type and title.' };
const RELEVANCE_ORDER = { name: 'Relevance', note: 'Without a sort key the best match comes first.' };
const ROADMAP_ORDER = { name: 'Default', note: 'Default order: the roadmap’s own, by status, then manual order, priority, type and title.' };

/**
 * The items page: one header and one search, filter and sort bar over the same items in two views, List (the table with its
 * status sections) and Roadmap (the tree by line). The bar is the page's, so it stands while a view loads. The view and the
 * Roadmap settings live in the URL beside the data view (`lib/view-url.ts`); an open item shows in the side sheet.
 */
export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/items' });
  const sheet = useItemSheet();
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  // The columns follow the room of the list, not of the window: a docked drawer takes room from it.
  const [area, setArea] = useState<HTMLElement | null>(null);
  const narrow = useNarrowArea(area);
  // The page area is the list and the side column together (the frame of the list): two full drawers need room for both and a readable list.
  const sheets = sheetsFor(sheet.shown.length, useWidthRem(area?.parentElement ?? null));
  const state = useMemo(() => searchToView(search, narrow), [search, narrow]);
  const page = readPage(search);

  // The first keystroke of a search is one Back step (it returns to the view before); the rest of the typing replaces that entry.
  // Every other change is one Back step. The page settings and the open item stay.
  // A view change drops the mark of the open: the entry below is no longer the page as it was.
  const change = useCallback(
    (next: DataViewState, replace = false) =>
      navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(next, narrow, prev), readPage(prev)), item: prev.item }), replace, state: () => ({}) }),
    [navigate, narrow]
  );
  // Switching the view is one Back step, with search, filters, sort, scope and the open item as they are. A setting replaces the
  // entry: it is no step of the view to go back to.
  const switchView = (view: ItemsView) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) });
  const setSettings = (next: Partial<PageSettings>) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), ...next }), replace: true });

  const found = useFound(useMemo(() => toItemFilter(state), [state]));
  const roadmap = page.view === 'roadmap';
  // The toolbar counts what the view shows. The tree reports its own count (it drops the types the roadmap hides and, with Hide done,
  // the done work); until it has, or in List, the count is that of the search and filters.
  const [counted, setCounted] = useState<RoadmapCount | null>(null);
  const count = (roadmap && counted) || { rows: found.rows, total: all.size };
  const blocked = useBlockedIds();
  const blocking = useMemo(() => blockingIds([...all.values()], (status) => workflow.status(status).archive), [all, workflow]);
  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values()), { blocked, blocking }), [workflow, all, blocked, blocking]);
  const scopes = useMemo(
    () =>
      [...scopableIds(all.values())]
        .flatMap((id) => all.get(id) ?? [])
        .map((row) => ({ value: row.id, label: row.title }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [all]
  );
  const tableColumns = useMemo(() => itemTableColumns(workflow, NO_BLOCKED), [workflow]);

  // Delete: a menu (a row's or the drawer's) asks, the lazy dialog names what the delete changes and does it, the lazy message offers Undo.
  const [deleting, setDeleting] = useState<string | null>(null);
  const [trashed, setTrashed] = useState<{ id: string; title: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const afterDelete = useRef<string | null>(null);
  const askDelete = (id: string) => {
    // The menu is still open: its button marks itself, and gets the focus back when Cancel closes the dialog.
    opener.current = document.querySelector<HTMLElement>('button[data-popup-open]');
    void loadTrashNotice();
    setDeleting(id);
  };
  const closeDelete = () => {
    setDeleting(null);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const deleted = (item: { id: string; title: string }) => {
    setDeleting(null);
    setTrashed(item);
    // The sheet of the item goes with it (with what was opened from it); the focus goes to the list once the row has left it.
    const at = sheet.path.indexOf(item.id);
    if (at >= 0) sheet.keep(at);
    afterDelete.current = item.id;
  };
  useEffect(() => {
    if (afterDelete.current !== null && !all.has(afterDelete.current)) {
      afterDelete.current = null;
      focusList(null);
    }
  }, [all]);
  const closeNotice = useCallback(() => setTrashed(null), []);

  // The help dialog (Base UI Dialog, about 24 kB gzip) loads on the first focus, hover or press of the Help button, or on `?` in the tree.
  const [help, setHelp] = useState(false);
  const [helpAsked, setHelpAsked] = useState(false);
  const askHelp = () => {
    setHelpAsked(true);
    setHelp(true);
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
          <PageHeader title="Items" />
          <ItemToolbar
            state={state}
            onChange={change}
            columns={columns}
            rows={count.rows}
            total={count.total}
            scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
            scopes={scopes}
            defaultOrder={roadmap ? ROADMAP_ORDER : state.search.trim() === '' ? LIST_ORDER : RELEVANCE_ORDER}
            error={found.error}
            views={<ViewSwitcher value={page.view} onValueChange={switchView} />}
            settings={
              <ViewSettingsMenu
                columns={roadmap ? undefined : { columns: tableColumns, view: toTableView(state), onView: (view) => change({ ...state, hidden: view.hidden }) }}
                options={
                  roadmap
                    ? [
                        { label: 'Hide done', checked: page.hideDone, onChange: (on) => setSettings({ hideDone: on }) },
                        { label: 'Fold completed runs', checked: page.fold, onChange: (on) => setSettings({ fold: on }) },
                        { label: 'Progress', checked: page.progress, onChange: (on) => setSettings({ progress: on }) }
                      ]
                    : undefined
                }
              />
            }
            help={
              <>
                <Button
                  icon={CircleQuestionMark}
                  label={roadmap ? 'Help (?)' : 'Help'}
                  aria-keyshortcuts={roadmap ? '?' : undefined}
                  onFocus={loadHelp}
                  onPointerEnter={loadHelp}
                  onClick={askHelp}
                />
                {helpAsked && (
                  <Suspense fallback={null}>
                    <HelpDialog open={help} onOpenChange={setHelp} tree={roadmap} trigger={false} />
                  </Suspense>
                )}
              </>
            }
          />
          {roadmap ? (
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
                onHelp={askHelp}
                onCount={setCounted}
              />
            </Suspense>
          ) : (
            <ItemsList state={state} onChange={change} found={found.rows} itemId={sheet.itemId} held={sheet.held} onOpen={sheet.open} onDelete={askDelete} />
          )}
          {deleting !== null && (
            <Suspense fallback={null}>
              <ItemDeleteDialog id={deleting} onClose={closeDelete} onDeleted={deleted} />
            </Suspense>
          )}
          {trashed && (
            <Suspense fallback={null}>
              <TrashNotice key={trashed.id} item={trashed} onClose={closeNotice} />
            </Suspense>
          )}
        </Stack>
      }
      side={
        sheet.shown.length > 0 && (
          <Suspense fallback={null}>
            <ItemDetails
              path={sheet.shown}
              sheets={sheets}
              open={sheet.path.length > 0 && (!sheet.desk || sheet.dock !== null)}
              docked={sheet.desk}
              dock={sheet.dock}
              expanded={sheet.expanded}
              onExpandedChange={sheet.setExpanded}
              onScope={(scope) => change({ ...state, scope }, true)}
              onDelete={askDelete}
              onClose={sheet.close}
              onKeep={sheet.keep}
              onStep={sheet.openFrom}
              onClosed={sheet.onClosed}
            />
          </Suspense>
        )
      }
    />
  );
}
