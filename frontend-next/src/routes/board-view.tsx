import { useEffect, useMemo } from 'react';
import { ItemBoard } from '@/components/board/item-board';
import type { DataViewState } from '@/components/data-view/data-view';
import { FoundNothing } from '@/components/find/found-nothing';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { buildBoard, groupChoices, groupingOf, type LaneOption } from '@/lib/board';
import { useProgress } from '@/lib/progress';
import { useBreakpoint } from '@/lib/breakpoints';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { parentAction, type MoveVerbs } from '@/lib/move-actions';
import { openParentIds, scopableIds } from '@/lib/scope';
import { isFiltered } from '@/components/find/facet-state';
import type { Found } from '@/lib/use-find';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { focusMain, useReturnFocus } from '@/lib/use-return-focus';
import type { PageSettings } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

/** What the board tells the page: the found cards and all cards, "Group by" with its values, and the lanes "Lanes" offers. */
export interface BoardCount extends RoadmapCount {
  group: { value: string; options: readonly { value: string; label: string }[] };
  lanes?: { options: readonly LaneOption[]; picked: readonly string[] };
}

interface BoardViewProps {
  state: DataViewState;
  onChange: (next: DataViewState, replace?: boolean) => void;
  /** What the page found for the search and filters. */
  found: Found['rows'];
  /** The page settings: "Group by", the picked lanes, the hidden columns and "Show containers" are the ones this view reads. */
  settings: PageSettings;
  onSettings: (next: Partial<PageSettings>) => void;
  /** The open item, whether its sheet is still held (for the focus return), and how a card opens it and the sheet closes. */
  itemId: string | null;
  held: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  /** Called with what the toolbar of the page shows of the board; `null` when the view leaves. */
  onCount: (count: BoardCount | null) => void;
  /** "Show all in the list" of a capped column: the List with this status, newest first. */
  onShowAll: (status: string) => void;
  onNewItem: () => void;
  /** What the menu of a card asks of the page. */
  verbs: Pick<ItemActionVerbs, 'copy' | 'edit' | 'waves' | 'complete' | 'scrap' | 'remove' | 'archive' | 'create'> & Pick<MoveVerbs, 'moveToParent'>;
}

/** The Board view of the items page: one column per status, under the toolbar of the page. It loads on its first use. */
export default function BoardView({ state, onChange, found, settings, onSettings, itemId, held, onOpen, onClose, onCount, onShowAll, onNewItem, verbs }: BoardViewProps) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const loaded = useStoreLoaded();
  const connection = useConnectionState();
  const phone = useBreakpoint() === 'phone';
  const { containers, group, lanes, hiddenColumns } = settings;
  const filtering = isFiltered(state);
  // The settings are read from the address anew on each render: their text says whether they changed.
  const listKey = `${hiddenColumns.join('\n')}\n\n${lanes.join('\n')}`;
  const grouping = groupingOf(group, workflow);
  const figures = useProgress(grouping !== null && grouping !== 'priority' && grouping !== 'type');
  const board = useMemo(
    () => buildBoard(all, found, workflow, { containers, group, lanes, hiddenColumns, filtering }, figures),
    [all, found, workflow, containers, group, listKey, filtering, figures]
  );

  // The toolbar counts cards: the found ones of all cards there. It also gets "Group by" and, on a grouped board, the lanes.
  const count = useMemo(
    () => ({
      rows: board.rows,
      total: board.total,
      group: { value: groupingOf(group, workflow) ?? '', options: groupChoices(workflow) },
      lanes: board.laneOptions.length > 0 ? { options: board.laneOptions, picked: board.picked } : undefined
    }),
    [board, group, workflow]
  );
  useEffect(() => {
    onCount(count);
    return () => onCount(null);
  }, [count, onCount]);

  useReturnFocus(itemId, held);

  const scopable = useMemo(() => scopableIds(all.values()), [all]);
  const openParents = useMemo(() => openParentIds(all.values(), workflow), [all, workflow]);
  const { moveToParent, ...common } = verbs;
  const menu = (row: Row) =>
    itemActions(row.id, {
      ...common,
      title: row.title,
      open: onOpen,
      childless: !openParents.has(row.id),
      scope: scopable.has(row.id) ? (id) => onChange({ ...state, scope: id }) : undefined,
      waves: scopable.has(row.id) ? verbs.waves : undefined,
      finished: workflow.status(row.status).archive,
      create: workflow.type(row.type).childTypes?.length === 0 ? undefined : verbs.create,
      // No "Move": the board does not show the hand order. The way to another parent stands alone.
      move: [parentAction(row.id, row, workflow.types, moveToParent)],
      connection
    });

  const escape = () => {
    if (state.search !== '') onChange({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  return (
    <ItemBoard
      phone={phone}
      loading={!workflow.ready || !loaded}
      items={all.size}
      total={board.cards}
      found={board.rows.length + board.hidden}
      hidden={board.hidden}
      onShowHidden={() => {
        onSettings({ hiddenColumns: [], lanes: [] });
        focusMain();
      }}
      containerTypes={workflow.types.filter((type) => type.emphasis).map((type) => type.name)}
      nothing={<FoundNothing state={state} total={board.total} onChange={onChange} />}
      onNewItem={connection === 'live' ? onNewItem : undefined}
      // The button leaves with its state: the focus goes to the board that comes.
      onShowContainers={() => {
        onSettings({ containers: true });
        focusMain();
      }}
      // Another group is another set of lanes: its folds and opened cells start anew.
      key={group ?? ''}
      columns={board.columns}
      lanes={board.lanes}
      expanded={board.expanded}
      locked={state.search.trim() !== ''}
      picked={lanes.join('\n')}
      parentOf={(row) => (row.parentId ? all.get(row.parentId)?.title : undefined)}
      menu={menu}
      openId={itemId}
      onOpen={onOpen}
      onShowAll={onShowAll}
      onEscape={escape}
    />
  );
}
