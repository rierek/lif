import { CircleQuestionMark } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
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
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { orderRows, type OrderConfig } from '@/lib/order';
import { useFound } from '@/lib/use-find';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

// The help dialog stays out of the first load.
const loadHelp = () => import('@/components/shell/help-dialog');
const HelpDialog = lazy(() => loadHelp().then((m) => ({ default: m.HelpDialog })));

interface ItemsListProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** The view switch, drawn in the toolbar. */
  views: ReactNode;
  /** The open item, whether its sheet is still held (for the focus return), and how a row opens it. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
}

/** The List view: the table of the found items, sorted, with the columns in the View settings. */
export default function ItemsList({ state, onChange, views, itemId, held, onOpen }: ItemsListProps) {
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

  useReturnFocus(itemId, held);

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
    <Stack gap={3}>
      <PageHeader title="Items" />
      <ItemToolbar
        state={state}
        onChange={onChange}
        columns={columns}
        rows={found.rows}
        total={all.size}
        scopeLabel={state.scope === null ? undefined : all.get(state.scope)?.title}
        error={found.error}
        views={views}
        settings={<ViewSettingsMenu columns={{ columns: tableColumns, view: toTableView(state), onView: (view) => onChange({ ...state, hidden: view.hidden }) }} />}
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
        onStateChange={onChange}
        scopable={scopable}
        onScope={(id) => onChange({ ...state, scope: id })}
        empty={
          filtered ? (
            <FoundNothing state={state} onChange={onChange} />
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
        onOpen={onOpen}
      />
    </Stack>
  );
}
