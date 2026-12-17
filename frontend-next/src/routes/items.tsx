import { Outlet, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { isFiltered, tagOptions } from '@/components/find/facet-state';
import { toItemFilter } from '@/components/find/item-filter';
import { FindBar } from '@/components/find/find-bar';
import { findColumns } from '@/components/find/find-columns';
import { FoundNothing } from '@/components/find/found-nothing';
import { DataTableColumnsMenu } from '@/components/data-table/data-table';
import { toTableView } from '@/components/data-view/data-view';
import { ItemsTable, itemsColumns } from '@/components/items-table/items-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useNarrow } from '@/lib/use-narrow';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/items' });
  const narrow = useNarrow();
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
  const change = (next: DataViewState, replace = false) => navigate({ to: '.', search: (previous) => viewToSearch(next, narrow, previous), replace });

  const columns = useMemo(() => findColumns(workflow, tagOptions(all.values())), [workflow, all]);
  const tableColumns = useMemo(() => itemsColumns(workflow), [workflow]);
  const scopable = useMemo(() => {
    const parents = new Set<string>();
    for (const row of all.values()) if (row.parentId) parents.add(row.parentId);
    return parents;
  }, [all]);

  const filtered = isFiltered(state);
  return (
    <>
      <FindBar
        state={state}
        onChange={change}
        columns={columns}
        rows={found.rows}
        total={all.size}
        scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
        error={found.error}
        after={<DataTableColumnsMenu columns={tableColumns} view={toTableView(state)} onView={(view) => change({ ...state, hidden: view.hidden })} />}
      />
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
            <FoundNothing state={state} onChange={change} />
          ) : (
            <p className="p-4 text-text-muted">
              No items yet. Create one with <code className="font-mono">lif create</code>.
            </p>
          )
        }
      />
      <Outlet />
    </>
  );
}
