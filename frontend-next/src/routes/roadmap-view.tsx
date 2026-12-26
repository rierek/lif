import { Check, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ItemActions } from '@/components/item/item-menu';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered } from '@/components/find/facet-state';
import { focusMain } from '@/lib/use-return-focus';
import { FoundNothing } from '@/components/find/found-nothing';
import type { ColumnFilter } from '@/components/column-menu/column-menu-popup';
import { ItemRoadmap } from '@/components/roadmap/item-roadmap';
import { useBlockedIds } from '@/lib/blocked';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { itemActions, type ItemAction, type ItemActionVerbs } from '@/lib/interaction-core';
import { parentAction, type MoveVerbs } from '@/lib/move-actions';
import { useProgress } from '@/lib/progress';
import { buildModel, flatten, roadmapNames, wayTo, type RoadmapRow } from '@/lib/roadmap';
import { useRowActions } from '@/lib/row-actions';
import { useFold } from '@/lib/use-fold';
import { fetchEveryItemId } from '@/lib/item-ids';
import { searchKey, useItemSearch } from '@/lib/use-item-search';
import { useRetryFocus } from '@/lib/use-retry-focus';
import type { Found } from '@/lib/use-find';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

/** Every fold open, to find what stands below a row. */
const EVERY = { has: () => true };

/** What the tree counts: the found rows it shows and how many rows it holds (hidden types and, with Hide done, done work left out). */
export interface RoadmapCount {
  rows: Found['rows'];
  total: number;
}

interface RoadmapViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The page settings: Hide done, fold completed runs and Progress are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The rows the toolbar counts and its fields, for the filters of the column heads. */
  filter: Pick<ColumnFilter, 'rows' | 'columns'>;
  /** The open item, and how a row opens it and the sheet closes. */
  itemId: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** What the menu of a row can do with its item. */
  verbs: Parameters<typeof useRowActions>[1] & Pick<ItemActionVerbs, 'copy'> & Pick<MoveVerbs, 'moveToParent'>;
  /** Called with what the tree counts, for the toolbar of the page; `null` when the view leaves. */
  onCount: (count: RoadmapCount | null) => void;
}

/**
 * The Roadmap view of the items page: the release lines and their work as a tree, under the toolbar of the page. The toolbar,
 * with the view button (hide done, fold done runs, progress) and the help, is the page's, so it shows while this view loads. The view
 * loads on its first use, so it stays out of the first load of the page.
 */
export default function RoadmapView({ state, onChange: change, found, settings, onSettings: setSettings, itemId, onOpen, onClose, onCount, filter, verbs }: RoadmapViewProps) {
  const blocked = useBlockedIds();
  const { hideDone, fold, progress } = settings;
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const figures = useProgress(progress);
  const names = roadmapNames(workflow);
  const model = useMemo(() => buildModel(all.values(), workflow), [all, workflow]);

  // A scope alone does not lock the folds: the tree starts with the way to the element, open, and the person folds as usual.
  const scope = state.scope !== null && model.byKey.has(state.scope) ? state.scope : null;
  const filtering = isFiltered({ ...state, scope: scope === null ? state.scope : null });
  const matched = useMemo(() => new Set(found.map((row) => row.id)), [found]);
  const way = useMemo(() => wayTo(model, scope), [model, scope]);
  const initial = useMemo(() => (way.length ? new Set([...model.expanded, ...way]) : model.expanded), [model, way]);
  const folds = useFold(initial, filtering);
  // A scope set on a tree that a person has folded opens its way too.
  useEffect(() => {
    folds.setMany(way, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new scope opens its way; later folds are the person's
  }, [scope]);
  const view = useMemo(() => ({ filtering, matched, hideDone, fold, sort: state.sort, blocked, scope: filtering ? null : scope }), [filtering, matched, hideDone, fold, state.sort, blocked, scope]);
  const rows = useMemo(() => flatten(model, workflow, view, folds.expanded), [model, workflow, view, folds.expanded]);

  const connection = useConnectionState();
  const rowActions = useRowActions(all, verbs, (id) => change({ ...state, scope: id }), connection);
  /** Folds or unfolds the row `key` and every row below it, the folded sets among them. */
  const setBelow = (key: string, open: boolean) => {
    const full = flatten(model, workflow, view, EVERY);
    const from = full.findIndex((row) => row.key === key);
    const to = full.findIndex((row, at) => at > from && row.depth <= full[from]!.depth);
    folds.setMany(
      full.slice(from, to < 0 ? undefined : to).flatMap((row) => (row.node.container && !row.note ? [row.key] : [])),
      open
    );
  };
  const foldEntries = (key: string): ItemAction[] => {
    const disabled = filtering ? 'The filter decides what is open.' : undefined;
    return [
      { id: 'item.expand-all', label: 'Expand all below', glyph: ChevronsUpDown, disabled, run: () => setBelow(key, true) },
      { id: 'item.collapse-all', label: 'Collapse all below', glyph: ChevronsDownUp, disabled, run: () => setBelow(key, false) }
    ];
  };
  const menu = (row: RoadmapRow): ItemActions | undefined => {
    const item = row.node.row;
    return item
      ? () =>
          itemActions(item.id, {
            ...rowActions(item),
            fold: row.node.kids.length > 0 ? foldEntries(row.key) : undefined,
            move: [parentAction(item.id, item, workflow.types, verbs.moveToParent)]
          })
      : undefined;
  };

  // The toolbar counts what the tree can show: not the types the roadmap hides, and with Hide done not the done work.
  const count = useMemo(() => {
    const kept = new Set(model.rows.filter((row) => !(hideDone && workflow.status(row.status).archive)).map((row) => row.id));
    return { rows: found.filter((row) => kept.has(row.id)), total: kept.size };
  }, [model, found, hideDone, workflow]);
  useEffect(() => {
    onCount(count);
    return () => onCount(null);
  }, [count, onCount]);

  const escape = () => {
    if (state.search !== '') change({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  // Done means no open item at all, in a line or outside of one (Unscheduled).
  const allDone = !hideDone && model.rows.length > 0 && model.rows.every((row) => workflow.status(row.status).archive);
  const noLines = model.rows.length === 0;
  // Archived lines are not in the store: without a row the server says whether there are some.
  const archivedFilter = useMemo(() => (noLines ? { type: [names.line] } : undefined), [noLines, names.line]);
  const archived = useItemSearch(archivedFilter, fetchEveryItemId);
  const asked = archived.key === searchKey(archivedFilter);
  const again = useRetryFocus(archived.retry, archived.error !== undefined, !asked);
  const [headOpen, setHeadOpen] = useState(false);
  // While a head menu is open the head stays: a cleared filter must not turn into the "done" note before its rows are there.
  const notice = rows.length > 0 || (headOpen && !filtering && model.rows.length > 0) ? null : model.rows.length === 0 ? 'project' : hideDone && !filtering ? 'done' : 'matches';

  return (
    <>
      {allDone && (
        <Stack direction="row" gap={2} align="center" data-testid="all-done">
          <Icon glyph={Check} />
          <Text variant="description">Everything is done.</Text>
        </Stack>
      )}
      {notice === 'project' ? (
        !asked ? null : archived.error ? (
          <Stack gap={2} align="start" data-testid="roadmap-error">
            <Alert>The archived {names.line}s could not be read.</Alert>
            {archived.retry && (
              <Button ref={again.button} appearance="outline" onClick={again.press}>
                Try again
              </Button>
            )}
          </Stack>
        ) : archived.ids.length > 0 ? (
          <EmptyState data-testid="roadmap-archived" message={`Every ${names.line} is archived. The Archive holds them.`} />
        ) : (
        <EmptyState
          data-testid="roadmap-empty"
          message={
            <>
              No {names.line}s yet. Create the first one with <Text variant="code">{`lif create "First ${names.line}" -t ${names.line}`}</Text>, and add work under it
              with <Text variant="code">--parent</Text>.
            </>
          }
        />
        )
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
      ) : (
        <>
          {/* With a filter the head row stays when nothing matches: a filter set in a column head can be undone there. */}
          {(notice === null || headOpen || Object.keys(state.facets).length > 0) && (
            <ItemRoadmap
              onHeadMenuChange={(open) => {
                setHeadOpen(open);
                if (!open && rows.length === 0 && Object.keys(state.facets).length === 0) focusMain();
              }}
              state={state}
              onChange={change}
              filter={filter}
              onHideProgress={() => setSettings({ progress: false })}
              rows={rows}
              progress={progress}
              figures={figures}
              selected={itemId}
              locked={filtering}
              onToggle={(row: RoadmapRow, open: boolean) => folds.setOpen(row.key, open)}
              onOpenItem={onOpen}
              menu={menu}
              onEscape={escape}
            />
          )}
          {notice === 'matches' && <FoundNothing state={state} total={count.total} onChange={change} />}
        </>
      )}
    </>
  );
}
