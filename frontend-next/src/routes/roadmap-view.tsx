import { useRouterState } from '@tanstack/react-router';
import { Check, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemActions } from '@/components/item/item-menu';
import type { DataViewState } from '@/components/data-view/data-view';
import { isFiltered } from '@/components/find/facet-state';
import { focusMain } from '@/lib/use-return-focus';
import { FoundNothing } from '@/components/find/found-nothing';
import type { ColumnFilter } from '@/components/column-menu/column-menu-popup';
import { ItemRoadmap, type NoteAction } from '@/components/roadmap/item-roadmap';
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
import { childAllowed } from '@/lib/start-new-item';
import { WRITES_OFF } from '@/lib/connection';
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
  /** "Expand all" and "Collapse all" of the view menu. */
  foldAll?: (open: boolean) => void;
  /** Why they are off. */
  foldOff?: string;
}

/** Why no fold entry works: the folds are locked. */
const FILTER_DECIDES = 'The filter decides what is open.';

interface RoadmapViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** Opens the Archive, limited to `scope` where there is one. */
  onShowArchived: (scope?: string) => void;
  /** Opens the form of a new item of type `type`. */
  onNewOfType: (type: string) => void;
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
  verbs: Parameters<typeof useRowActions>[1] & Pick<ItemActionVerbs, 'copy' | 'create'> & Pick<MoveVerbs, 'moveToParent'>;
  /** Called with what the tree counts, for the toolbar of the page; `null` when the view leaves. */
  onCount: (count: RoadmapCount | null) => void;
}

/**
 * The Roadmap view of the items page: the release lines and their work as a tree, under the toolbar of the page. The toolbar,
 * with the view button (hide done, fold done runs, progress) and the help, is the page's, so it shows while this view loads. The view
 * loads on its first use, so it stays out of the first load of the page.
 */
export default function RoadmapView({ state, onChange: change, found, settings, onSettings: setSettings, itemId, onOpen, onClose, onCount, filter, verbs, onShowArchived, onNewOfType }: RoadmapViewProps) {
  const blocked = useBlockedIds();
  const { hideDone, fold, progress } = settings;
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  // Also with Progress off: they say why an open element shows no rows.
  const figures = useProgress();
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
  /** Folds or unfolds every row, or the row `key` and every row below it, the folded sets among them. */
  const foldRows = (open: boolean, key?: string) => {
    const full = flatten(model, workflow, view, EVERY);
    const from = key === undefined ? 0 : full.findIndex((row) => row.key === key);
    const to = key === undefined ? -1 : full.findIndex((row, at) => at > from && row.depth <= full[from]!.depth);
    folds.setMany(
      full.slice(from, to < 0 ? undefined : to).flatMap((row) => (row.node.container && !row.note ? [row.key] : [])),
      open
    );
  };
  // One function for the life of the view, so the count does not change with every fold.
  const latestFold = useRef(foldRows);
  latestFold.current = foldRows;
  const foldAll = useCallback((open: boolean) => latestFold.current(open), []);
  const foldEntries = (key: string): ItemAction[] => {
    const disabled = filtering ? FILTER_DECIDES : undefined;
    return [
      { id: 'item.expand-all', label: 'Expand all below', glyph: ChevronsUpDown, disabled, run: () => foldRows(true, key) },
      { id: 'item.collapse-all', label: 'Collapse all below', glyph: ChevronsDownUp, disabled, run: () => foldRows(false, key) }
    ];
  };

  // "Show in Roadmap": the way to the item opens, the folded sets around it too, and the item itself.
  const reveal = useRouterState({ select: (s) => s.location.state.reveal });
  const revealAt = useRouterState({ select: (s) => s.location.state.revealAt }) ?? 0;
  const target = reveal !== undefined && model.byKey.has(reveal) ? reveal : undefined;
  // Once per ask: a drawer opened and closed brings the entry with `reveal` back, and the folds made meanwhile stay.
  const opened = useRef<number>(undefined);
  useEffect(() => {
    if (target === undefined || opened.current === revealAt) return;
    opened.current = revealAt;
    // The whole tree: the address of the ask can still be on its way, with the view before narrowed.
    const full = flatten(model, workflow, { ...view, filtering: false, hideDone: false, scope: null }, EVERY);
    let at = full.findIndex((row) => row.key === target);
    if (at < 0) return;
    const keys = [target];
    for (let depth = full[at]!.depth; --at >= 0; ) {
      if (full[at]!.depth >= depth) continue;
      depth = full[at]!.depth;
      keys.push(full[at]!.key);
    }
    folds.setMany(keys, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per ask; later folds are the person's
  }, [target, revealAt]);
  const revealing = useMemo(() => (target === undefined ? null : { key: target, at: revealAt }), [target, revealAt]);

  const writesOff = connection === 'live' ? undefined : WRITES_OFF[connection];
  /** The ways out of an open element without rows; none before the numbers are there. */
  const noteActions = ({ note, node }: RoadmapRow): NoteAction[] => {
    const item = node.row;
    const figure = item && figures?.get(item.id);
    if (note !== 'empty' || !item || !figure) return [];
    const actions: NoteAction[] = [];
    if (figure.total > 0) actions.push({ label: 'Show them', run: () => onShowArchived(item.id) });
    if (verbs.create && childAllowed(item, workflow) === true) actions.push({ label: 'New child', disabled: writesOff, run: () => verbs.create!(item.id) });
    return actions;
  };
  const menu = (row: RoadmapRow): ItemActions | undefined => {
    const item = row.node.row;
    return item
      ? () =>
          itemActions(item.id, {
            ...rowActions(item),
            // The row is in the Roadmap already.
            roadmap: undefined,
            fold: row.node.kids.length > 0 ? foldEntries(row.key) : undefined,
            move: [parentAction(item.id, item, workflow.types, verbs.moveToParent)]
          })
      : undefined;
  };

  // The toolbar counts what the tree can show: not the types the roadmap hides, and with Hide done not the done work.
  const count = useMemo(() => {
    const kept = new Set(model.rows.filter((row) => !(hideDone && workflow.status(row.status).archive)).map((row) => row.id));
    return { rows: found.filter((row) => kept.has(row.id)), total: kept.size, foldAll, foldOff: filtering ? FILTER_DECIDES : undefined };
  }, [model, found, hideDone, workflow, filtering, foldAll]);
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
  // Under a scope only its element is missing, or the one above it that is done: the rest of the project may hold open work, and
  // an open line above it shows without saying why the element does not.
  const doneInScope = hideDone && !filtering ? way.map((key) => model.byKey.get(key)!).find((node) => node.row && workflow.status(node.row.status).archive) : undefined;
  const notice = (rows.length > 0 && !doneInScope) || (headOpen && !filtering && model.rows.length > 0) ? null : model.rows.length === 0 ? 'project' : hideDone && !filtering ? 'done' : 'matches';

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
          <EmptyState
            data-testid="roadmap-archived"
            message={`Every ${names.line} is archived. The Archive holds them.`}
            actions={
              <Button appearance="outline" onClick={() => onShowArchived()}>
                Go to Archive
              </Button>
            }
          />
        ) : (
          <EmptyState
            data-testid="roadmap-empty"
            title={`No ${names.line}s yet`}
            message={`Create ${/^[aeiou]/i.test(names.line) ? 'an' : 'a'} ${names.line}, then add work under it.`}
            actions={
              <Button appearance="outline" disabled={!!writesOff} title={writesOff} onClick={() => onNewOfType(names.line)}>
                New {names.line}
              </Button>
            }
          />
        )
      ) : notice === 'done' ? (
        <EmptyState
          data-testid="roadmap-done"
          message={doneInScope ? `“${doneInScope.title}” is done, and done items are hidden.` : 'Nothing left to do: all work is done, and done items are hidden.'}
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
              noteActions={noteActions}
              reveal={revealing}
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
