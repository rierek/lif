import { useNavigate, useSearch } from '@tanstack/react-router';
import { Check, Settings } from 'lucide-react';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { DataTableColumnsMenu } from '@/components/data-table/data-table';
import { toTableView, type DataViewState } from '@/components/data-view/data-view';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { toItemFilter } from '@/components/find/item-filter';
import { ItemToolbar } from '@/components/find/item-toolbar';
import { ViewSwitcher } from '@/components/find/view-switcher';
import { itemTableColumns } from '@/components/items-table/columns';
import { ItemTable } from '@/components/items-table/item-table';
import { ItemRoadmap } from '@/components/roadmap/item-roadmap';
import { HelpDialog } from '@/components/shell/help-dialog';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Select } from '@/components/ui/select';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { buildModel, flatten, roadmapNames, type RoadmapNode, type RoadmapRow } from '@/lib/roadmap';
import { useFold } from '@/lib/use-fold';
import { useFound } from '@/lib/use-find';
import { useItemSheet } from '@/lib/use-item-sheet';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useNarrowArea } from '@/lib/use-narrow';
import { readRoadmap, searchToView, viewToSearch, withRoadmap, type RoadmapSettings, type ViewSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

// The side sheet and its content stay out of the first load.
const ItemDetails = lazy(() => import('@/routes/item-details'));

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const options = (nodes: readonly RoadmapNode[]) => nodes.map((n) => ({ value: n.key, label: n.title }));

/**
 * The roadmap page: the release lines and their work as a tree (or the same items as the table), with the search, filters and
 * sort of the items page, a line picker, the settings (hide done, fold done runs) and the help. The settings and the view live in
 * the URL; an open item shows in the side sheet.
 */
export function RoadmapPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/roadmap' });
  const sheet = useItemSheet();
  const [area, setArea] = useState<HTMLElement | null>(null);
  const narrow = useNarrowArea(area);
  const state = useMemo(() => searchToView(search, narrow), [search, narrow]);
  const settings = useMemo(() => readRoadmap(search), [search]);
  const { hideDone, fold, list } = settings;
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const live = useConnectionState() === 'live';
  const names = roadmapNames(workflow);
  const model = useMemo(() => buildModel(all.values(), workflow), [all, workflow]);

  const filtering = isFiltered(state);
  const found = useFound(useMemo(() => toItemFilter(state), [state]));
  const matched = useMemo(() => new Set(found.rows.map((row) => row.id)), [found.rows]);
  const folds = useFold(model.expanded, filtering);
  const [unfold, setUnfold] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(
    () => flatten(model, workflow, { filtering, matched, hideDone, fold, unfold, sort: state.sort }, folds.expanded),
    [model, workflow, filtering, matched, hideDone, fold, unfold, state.sort, folds.expanded]
  );

  // A view change is one Back step; the rest of the typing of a search replaces it. The open item and the settings stay.
  const change = useCallback(
    (next: DataViewState, replace = false) =>
      navigate({ to: '.', search: (prev: ViewSearch) => ({ ...withRoadmap(viewToSearch(next, narrow, prev), readRoadmap(prev)), item: prev.item }), replace, state: () => ({}) }),
    [navigate, narrow]
  );
  // A setting replaces the entry: it is no step of the view to go back to.
  const setSettings = (next: Partial<RoadmapSettings>) =>
    navigate({ to: '.', search: (prev: ViewSearch) => withRoadmap(prev, { ...readRoadmap(prev), ...next }), replace: true });

  // The line picker: choosing a line or item opens the way to it and moves the cursor there; a hidden one is shown first.
  const [pick, setPick] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ key: string; seq: number }>();
  const fallback = (model.open.find((m) => m.status === names.active) ?? model.open[0] ?? model.groups[0])?.key ?? '';
  const revealLine = (key: string) => {
    const node = model.byKey.get(key);
    if (!node) return;
    setPick(key);
    const closed = (n: RoadmapNode | null) => n !== null && n.status !== null && workflow.status(n.status).archive;
    if (filtering || (hideDone && (closed(node) || closed(node.parent)))) {
      const open = { ...state, search: '', facets: {}, blocked: false, blocking: false, scope: null };
      navigate({ to: '.', search: (prev: ViewSearch) => ({ ...withRoadmap(viewToSearch(open, narrow, prev), { ...readRoadmap(prev), hideDone: false }), item: prev.item }) });
    }
    const path: RoadmapNode[] = [];
    for (let n: RoadmapNode | null = node; n; n = n.parent) path.push(n);
    setUnfold((prev) => new Set([...prev, ...path.map((n) => n.key)]));
    folds.openAll(path.slice(node.container ? 0 : 1).map((n) => n.key));
    setReveal((prev) => ({ key, seq: (prev?.seq ?? 0) + 1 }));
  };
  const unscheduled = model.groups.filter((g) => g.status === null);
  const lineGroups = [
    { label: 'Open', options: [...options(model.open), ...options(unscheduled)] },
    ...model.groups.filter((g) => g.status !== null).map((g) => ({ label: g.title, options: options(g.kids) }))
  ];

  const [help, setHelp] = useState(false);
  const escape = () => {
    if (state.search !== '') change({ ...state, search: '' });
    else if (sheet.itemId) sheet.close();
    else return false;
    return true;
  };

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const tableColumns = useMemo(() => itemTableColumns(workflow), [workflow]);
  const shownRows = useMemo(() => {
    const kept = new Set(model.rows.map((row) => row.id));
    return found.rows.filter((row) => kept.has(row.id) && !(hideDone && workflow.status(row.status).archive));
  }, [found.rows, model.rows, hideDone, workflow]);
  const scopable = useMemo(() => new Set(model.rows.flatMap((row) => (row.parentId ? [row.parentId] : []))), [model.rows]);
  const allDone = !model.open.length && model.groups.some((g) => g.status !== null) && !hideDone;
  const notice = rows.length > 0 ? null : model.rows.length === 0 ? 'project' : hideDone && !filtering ? 'done' : 'matches';
  const summary = model.total ? `${model.completed} of ${model.total} items done` : 'No items';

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
          <PageHeader
            title="Roadmap"
            actions={
              <Select
                label={capital(names.line)}
                groups={lineGroups}
                value={pick ?? fallback}
                onValueChange={revealLine}
                placeholder={`No ${names.line}s`}
                disabled={list}
              />
            }
          />
          <ItemToolbar
            compact
            state={state}
            onChange={change}
            columns={columns}
            rows={shownRows}
            total={model.rows.length}
            scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
            error={found.error}
            after={
              <>
                <ViewSwitcher value={list ? 'list' : 'tree'} onValueChange={(view) => setSettings({ list: view === 'list' })} />
                {list && <DataTableColumnsMenu columns={tableColumns} view={toTableView(state)} onView={(view) => change({ ...state, hidden: view.hidden })} />}
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button icon={Settings} label="Settings" />} />
                  <DropdownMenuContent>
                    <DropdownMenuCheckboxItem checked={hideDone} onCheckedChange={(on) => setSettings({ hideDone: on })}>
                      Hide done
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={fold} onCheckedChange={(on) => setSettings({ fold: on })}>
                      Fold completed runs
                    </DropdownMenuCheckboxItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <HelpDialog open={help} onOpenChange={setHelp} />
              </>
            }
          />
          {allDone && (
            <Stack direction="row" gap={2} align="center" data-testid="all-done">
              <Icon glyph={Check} />
              <Text variant="description">Everything is done. {model.total} items completed.</Text>
            </Stack>
          )}
          {list ? (
            <ItemTable
              rows={shownRows}
              loading={!workflow.ready || (all.size === 0 && !live)}
              filtered={filtering}
              state={state}
              onStateChange={change}
              scopable={scopable}
              onScope={(id) => change({ ...state, scope: id })}
              empty={filtering ? <FoundNothing state={state} onChange={change} /> : <EmptyState message="No items yet." />}
              selected={sheet.itemId}
              onOpen={sheet.open}
            />
          ) : notice === 'project' ? (
            <EmptyState
              data-testid="roadmap-empty"
              message={
                <>
                  No {names.line}s yet. Create the first one with <Text variant="code">{`lif create "First ${names.line}" -t ${names.line}`}</Text>, and add work under it
                  with <Text variant="code">--parent</Text>.
                </>
              }
            />
          ) : notice === 'done' ? (
            <EmptyState
              data-testid="roadmap-done"
              message="Nothing left to do: all work is done, and done items are hidden."
              actions={
                <Button appearance="outline" onClick={() => setSettings({ hideDone: false })}>
                  Show done items
                </Button>
              }
            />
          ) : notice === 'matches' ? (
            <FoundNothing state={state} onChange={change} />
          ) : (
            <ItemRoadmap
              rows={rows}
              selected={sheet.itemId}
              locked={filtering}
              onToggle={(row: RoadmapRow, open: boolean) => folds.setOpen(row.key, open)}
              onOpenItem={sheet.open}
              onEscape={escape}
              onHelp={() => setHelp(true)}
              reveal={reveal}
            />
          )}
          <Text variant="meta" aria-live="polite" data-testid="roadmap-summary">
            {summary}
          </Text>
        </Stack>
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
              onScope={(id) => change({ ...state, scope: id }, true)}
              onClose={sheet.close}
              onClosed={sheet.onClosed}
            />
          </Suspense>
        )
      }
    />
  );
}
