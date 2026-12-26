import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnArchive } from '@/components/board/board-list';
import { ItemBoard } from '@/components/board/item-board';
import type { DataViewState } from '@/components/data-view/data-view';
import { FoundNothing } from '@/components/find/found-nothing';
import { Toast } from '@/components/ui/toast';
import { AppOverlaysContext } from '@/lib/app-overlays';
import { WRITES_OFF } from '@/lib/connection';
import { moveColumn, statusColumnsOf, writtenOrder } from '@/lib/column-order';
import { heldBack } from '@/lib/held-back';
import type { RoadmapCount } from '@/routes/roadmap-view';
import { buildBoard, groupChoices, groupingOf, type Board, type LaneOption } from '@/lib/board';
import { useProgress } from '@/lib/progress';
import { useBreakpoint } from '@/lib/breakpoints';
import { itemActions, type ItemActionVerbs } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { parentAction, type MoveVerbs } from '@/lib/move-actions';
import { openParentIds, roadmapOff, scopableIds } from '@/lib/scope';
import { useCardMove } from '@/lib/use-card-move';
import { isFiltered } from '@/components/find/facet-state';
import type { Found } from '@/lib/use-find';
import { useConnectionState, useSnapshot, useStoreLoaded } from '@/lib/use-items';
import { focusMain, useReturnFocus, reveal } from '@/lib/use-return-focus';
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
  verbs: Pick<ItemActionVerbs, 'copy' | 'edit' | 'roadmap' | 'waves' | 'remove' | 'archive' | 'create' | 'itemOff'> &
    Pick<MoveVerbs, 'moveToParent'> & {
      /** Open the dialog; `onEnd` hears whether it closed the item. */
      complete: (id: string, opener: HTMLElement | null, onEnd?: (done: boolean) => void) => void;
      scrap: (id: string, opener: HTMLElement | null, onEnd?: (done: boolean) => void) => void;
      /** Archive several items at once, without a question. */
      archiveAll: (ids: readonly string[], opener: HTMLElement | null, onEnd: (done: boolean) => void) => void;
    };
}

/** The Board view of the items page: one column per status, under the toolbar of the page. It loads on its first use. */
export default function BoardView({ state, onChange, found, settings, onSettings, itemId, held, onOpen, onClose, onCount, onShowAll, onNewItem, verbs }: BoardViewProps) {
  const { rows: all } = useSnapshot();
  const workflow = useWorkflow();
  const loaded = useStoreLoaded();
  const connection = useConnectionState();
  const phone = useBreakpoint() === 'phone';
  const { containers, group, lanes, hiddenColumns, statusOrder } = settings;
  const statusFilter = state.facets.status;
  const filtering = isFiltered(state);
  // The settings are read from the address anew on each render: their text says whether they changed.
  const listKey = [hiddenColumns, lanes, statusOrder].map((list) => list.join('\n')).join('\n\n');
  const { openStep } = useContext(AppOverlaysContext);
  const setStatus = (id: string, opener: HTMLElement | null) => openStep('status', opener, id);
  // The lanes of the board as drawn: a move reads them when it runs, after they are built.
  const drawn = useRef<Board['lanes']>([]);
  const cards = useCardMove({
    lanes: () => drawn.current,
    workflow,
    connection,
    ask: (kind, id, opener) => new Promise((resolve) => verbs[kind](id, opener, resolve))
  });
  const grouping = groupingOf(group, workflow);
  const figures = useProgress(grouping !== null && grouping !== 'priority' && grouping !== 'type');
  const board = useMemo(() => {
    const { shown } = cards;
    const rows = shown ? new Map([...all].map(([id, row]) => [id, shown(row)])) : all;
    return buildBoard(rows, shown ? found.map(shown) : found, workflow, { containers, group, lanes, hiddenColumns, statusOrder, statusFilter, filtering }, figures);
  }, [all, found, workflow, containers, group, listKey, statusFilter, filtering, figures, cards.shown]);
  drawn.current = board.lanes;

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
  const { moveToParent, archiveAll, ...common } = verbs;
  const writesOff = connection === 'live' ? undefined : WRITES_OFF[connection];
  // The items of an "Archive all" on its way: the button of their column says so.
  const [archiving, setArchiving] = useState<ReadonlySet<string>>();
  const archive: ColumnArchive = {
    off: (rows) => writesOff ?? rows.map((row) => heldBack(row.id)).find(Boolean),
    busy: (rows) => !!archiving && rows.some((row) => archiving.has(row.id)),
    run: (ids, opener) => {
      const column = board.columns.findIndex((each) => each.status.name === all.get(ids[0]!)?.status);
      const mine = new Set(ids);
      setArchiving(mine);
      archiveAll(ids, opener, (done) => {
        // A later "Archive all" keeps its own state.
        setArchiving((now) => (now === mine ? undefined : now));
        // The button left with its cards: the focus goes to the first card of its column, else of the board.
        if (done)
          requestAnimationFrame(() => {
            const at = document.activeElement;
            if (!at || at === document.body || at.closest('[data-board]')) reveal({ column });
          });
      });
    }
  };
  const menu = (row: Row) =>
    itemActions(row.id, {
      ...common,
      title: row.title,
      open: onOpen,
      childless: !openParents.has(row.id),
      scope: scopable.has(row.id) ? (id) => onChange({ ...state, scope: id }) : undefined,
      roadmapOff: roadmapOff(row.id, all, workflow),
      waves: scopable.has(row.id) ? verbs.waves : undefined,
      finished: workflow.status(row.status).archive,
      create: workflow.type(row.type).childTypes?.length === 0 ? undefined : verbs.create,
      // No "Move": the board does not show the hand order. The ways to another status and another parent stand alone.
      status: setStatus,
      move: [parentAction(row.id, row, workflow.types, moveToParent)],
      connection
    });

  const moveStatus = (status: string, step: 1 | -1) => {
    const { order, defaults } = statusColumnsOf(workflow, all.values(), statusOrder);
    const next = moveColumn(order, status, step, board.columns.map((column) => column.status.name));
    onSettings({ statusOrder: writtenOrder(next, defaults) });
  };

  const escape = () => {
    if (state.search !== '') onChange({ ...state, search: '' });
    else if (itemId) onClose();
    else return false;
    return true;
  };

  return (
    <>
    <ItemBoard
      phone={phone}
      banner={cards.banner}
      movable={connection === 'live'}
      onMove={(drop) => void cards.move(drop)}
      onSetStatus={setStatus}
      archive={archive}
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
      onMoveColumn={moveStatus}
      onHideColumn={(status) => {
        onSettings({ hiddenColumns: [...hiddenColumns, status] });
        // The column held every card the board shows: the board gives way to a note, and the page takes the focus.
        if (board.rows.every((row) => row.status === status)) focusMain();
      }}
      onEscape={escape}
    />
    {cards.said && (
      <Toast key={cards.said.count} message={cards.said.message} onUndo={cards.said.undo} undoing={cards.undoing} onDismiss={cards.dismissSaid} />
    )}
    </>
  );
}
