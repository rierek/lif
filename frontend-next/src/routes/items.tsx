import { Outlet, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';
import { FacetBar, type FacetField } from '@/components/facets/facet-bar';
import { isFiltered, tagOptions } from '@/components/facets/facet-state';
import { toItemFilter } from '@/components/facets/item-filter';
import { FoundNothing, SearchBox } from '@/components/facets/search-box';
import { SortControl } from '@/components/facets/sort-control';
import { ItemsTable } from '@/components/items-table/items-table';
import type { DataViewState } from '@/components/data-view/data-view';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

export function ItemsPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: '/items' });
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
  const change = (next: DataViewState, replace = false) => navigate({ to: '.', search: () => viewToSearch(next), replace });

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
  return (
    <>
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
      />
      <Outlet />
    </>
  );
}
