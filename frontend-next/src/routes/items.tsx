import { useNavigate, useSearch } from '@tanstack/react-router';
import { CircleQuestionMark } from 'lucide-react';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { ViewSettingsMenu } from '@/components/find/view-settings-menu';
import { toTableView } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { ItemTable } from '@/components/items-table/item-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useItemSheet } from '@/lib/use-item-sheet';
import { useNarrowArea } from '@/lib/use-narrow';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

// The side sheet and its content and the help dialog stay out of the first load.
const loadHelp = () => import('@/components/shell/help-dialog');
const HelpDialog = lazy(() => loadHelp().then((m) => ({ default: m.HelpDialog })));
const ItemDetails = lazy(() => import('@/routes/item-details'));

export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/items' });
  const sheet = useItemSheet();
  const itemId = sheet.itemId;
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

  useReturnFocus(itemId, sheet.held);

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const tableColumns = useMemo(() => itemTableColumns(workflow, NO_BLOCKED), [workflow]);
  const scopable = useMemo(() => {
    const parents = new Set<string>();
    for (const row of all.values()) if (row.parentId) parents.add(row.parentId);
    return parents;
  }, [all]);

  const filtered = isFiltered(state);
  // The help dialog (Base UI Dialog, about 24 kB gzip) loads on the first focus, hover or press of the Help button.
  const [help, setHelp] = useState(false);
  const [helpAsked, setHelpAsked] = useState(false);
  return (
    <SplitView
      docked={sheet.docked}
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
            rows={found.rows}
            total={all.size}
            scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
            error={found.error}
            settings={<ViewSettingsMenu columns={{ columns: tableColumns, view: toTableView(state), onView: (view) => change({ ...state, hidden: view.hidden }) }} />}
            help={
              <>
                <Button
                  icon={CircleQuestionMark}
                  label="Help"
                  onFocus={loadHelp}
                  onPointerEnter={loadHelp}
                  onClick={() => {
                    setHelpAsked(true);
                    setHelp(true);
                  }}
                />
                {helpAsked && (
                  <Suspense fallback={null}>
                    <HelpDialog open={help} onOpenChange={setHelp} trigger={false} />
                  </Suspense>
                )}
              </>
            }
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
            onOpen={sheet.open}
          />
        </Stack>
      }
      side={
        sheet.shown !== null && (
          <Suspense fallback={null}>
            <ItemDetails
              id={sheet.shown}
              open={itemId !== null && (!sheet.desk || sheet.dock !== null)}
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
