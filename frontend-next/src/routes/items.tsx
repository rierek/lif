import { useNavigate, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import ItemsList from '@/routes/items-list';
import { ViewSwitcher } from '@/components/find/view-switcher';
import type { DataViewState } from '@/components/data-view/data-view';
import { PageHeader } from '@/components/shell/page-header';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { useItemSheet } from '@/lib/use-item-sheet';
import { useNarrowArea } from '@/lib/use-narrow';
import { readPage, searchToView, viewToSearch, withPage, type ItemsView, type PageSettings } from '@/lib/view-url';

// The side sheet and its content stay out of the first load, and so does the Roadmap view.
const ItemDetails = lazy(() => import('@/routes/item-details'));
const RoadmapView = lazy(() => import('@/routes/roadmap-view'));

/**
 * The items page: one search, filter and sort bar over the same items in two views, List (the table with its status
 * sections) and Roadmap (the tree by line). The view and the Roadmap settings live in the URL beside the data view
 * (`lib/view-url.ts`); an open item shows in the side sheet.
 */
export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/items' });
  const sheet = useItemSheet();
  // The columns follow the room of the list, not of the window: a docked drawer takes room from it.
  const [area, setArea] = useState<HTMLElement | null>(null);
  const narrow = useNarrowArea(area);
  const state = useMemo(() => searchToView(search, narrow), [search, narrow]);
  const page = useMemo(() => readPage(search), [search]);

  // The first keystroke of a search is one Back step (it returns to the view before); the rest of the typing replaces that entry.
  // Every other change is one Back step. The page settings and the open item stay.
  // A view change drops the mark of the open: the entry below is no longer the page as it was.
  const change = useCallback(
    (next: DataViewState, replace = false) =>
      navigate({ to: '.', search: (prev) => ({ ...withPage(viewToSearch(next, narrow, prev), readPage(prev)), item: prev.item }), replace, state: () => ({}) }),
    [navigate, narrow]
  );
  // Switching the view is one Back step, with search, filters, sort, scope and the open item as they are.
  const switchView = (view: ItemsView) =>
    navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) });
  // A setting replaces the entry: it is no step of the view to go back to.
  const setSettings = (next: Partial<PageSettings>) => navigate({ to: '.', search: (prev) => withPage(prev, { ...readPage(prev), ...next }), replace: true });
  const scopeTo = useCallback((scope: string) => change({ ...state, scope }, true), [change, state]);

  const views = <ViewSwitcher value={page.view} onValueChange={switchView} />;
  return (
    <SplitView
      docked={sheet.docked}
      expanded={sheet.expanded}
      sideLabel="Item"
      sideHeight={sheet.room}
      mainRef={setArea}
      sideRef={sheet.setDock}
      main={
        page.view === 'roadmap' ? (
          <Suspense
            fallback={
              <Stack gap={3}>
                <PageHeader title="Items" />
              </Stack>
            }
          >
            <RoadmapView state={state} onChange={change} views={views} settings={page} onSettings={setSettings} itemId={sheet.itemId} onOpen={sheet.open} onClose={sheet.close} />
          </Suspense>
        ) : (
          <ItemsList state={state} onChange={change} views={views} itemId={sheet.itemId} held={sheet.held} onOpen={sheet.open} />
        )
      }
      side={
        sheet.shown !== null && (
          <Suspense fallback={null}>
            <ItemDetails
              id={sheet.shown}
              open={sheet.itemId !== null && (!sheet.desk || sheet.dock !== null)}
              docked={sheet.desk}
              dock={sheet.dock}
              expanded={sheet.expanded}
              onExpandedChange={sheet.setExpanded}
              onScope={scopeTo}
              onClose={sheet.close}
              onClosed={sheet.onClosed}
            />
          </Suspense>
        )
      }
    />
  );
}
