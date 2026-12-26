import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type Announcements,
  type CollisionDetection,
  type Modifier,
  type Over
} from '@dnd-kit/core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { BoardCard } from '@/components/board/board-card';
import { BoardFoot } from '@/components/board/board-foot';
import { columnRows, type BoardListProps } from '@/components/board/board-list';
import { columnEntries, columnName } from '@/components/board/column-entries';
import { ColumnMenu } from '@/components/column-menu/column-menu';
import { useColumnHeads } from '@/components/column-menu/use-column-heads';
import { LaneHead } from '@/components/board/lane-head';
import { StatusLabel } from '@/components/item/status-label';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { GroupLabel } from '@/components/ui/group-label';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import {
  CELL_PAD,
  drawnIndices,
  LANE_GAP,
  laneLayout,
  laneOfCard,
  moveTarget,
  nextColumn,
  nextTarget,
  PITCH,
  shownRows,
  visibleRange,
  type BoardColumn,
  type BoardLane,
  type MoveTarget,
  type NavLane
} from '@/lib/board';
import { interaction, type InteractionId } from '@/lib/interactions';
import type { Row } from '@/lib/live-store';
import { arrowKey, singleKeyOff } from '@/lib/single-keys';
import { boardPlaces, keyOf, targetOf, useBoardFocus } from '@/lib/use-board-focus';
import { versionOf, type Drop } from '@/lib/use-card-move';
import { useFold } from '@/lib/use-fold';
import { useWorkflow } from '@/lib/workflow';

export interface BoardGridProps extends BoardListProps {
  /** The lanes that start open, until a person folds or unfolds one. */
  expanded: ReadonlySet<string>;
  /** A search is on: every lane is open and nothing folds. */
  locked: boolean;
  /** The lanes a person picked, as one text: only its change may open a lane. */
  picked?: string;
  /** Escape on a card: `true` when there was something to leave. */
  onEscape: () => boolean;
  /** Cards can be dragged: off while nothing can be written. */
  movable: boolean;
  /** A card was dropped, or moved by Shift and an arrow. */
  onMove: (drop: Drop) => void;
  /** `s`: choose the status of the card, or of the container of a lane. */
  onSetStatus: (id: string, opener: HTMLElement) => void;
}

/** A cell a card can be dropped on; `lane` is `null` for a column head, which means the own lane of the card. */
interface Spot {
  lane: string | null;
  status: string;
}

/** The card in the hand, and the board as it was when it was lifted: it stays so until the drag ends. */
interface Held {
  row: Row;
  lane: string;
  seen: string;
  columns: readonly BoardColumn[];
  lanes: readonly BoardLane[];
}

const HEAD_SPOT = 'head\n';
/** The room the card in the hand keeps to the edges of the window, in px. */
const EDGE = 8;

// dnd-kit types what a draggable and a droppable carry as anything: `DraggableCard` and `DropSpot` alone set it.
const cardOf = (active: Active) => active.data.current as { row: Row; lane: string };
const spotOf = (over: Over | null) => over?.data.current as Spot | undefined;

/** A mouse or pen lifts a card anywhere on it, a finger only at its grip, so elsewhere it scrolls; the menu never lifts, and a press with Ctrl asks for it (a Mac). */
class CardSensor extends PointerSensor {
  static override activators = [
    {
      eventName: 'onPointerDown' as const,
      handler: ({ nativeEvent: event, currentTarget }: ReactPointerEvent) => {
        const target = event.target as Element;
        // The open menu is drawn elsewhere, but its events still bubble through the card.
        if (!event.isPrimary || event.button !== 0 || event.ctrlKey || !currentTarget.contains(target) || target.closest('button:not([data-board-target])')) return false;
        return event.pointerType !== 'touch' || target.closest('[data-grip]') !== null;
      }
    }
  ];
}

function DraggableCard({ lane, movable, ...card }: ComponentProps<typeof BoardCard> & { lane: string; movable: boolean }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.row.id, data: { row: card.row, lane }, disabled: !movable });
  return <BoardCard {...card} nodeRef={setNodeRef} drag={movable ? listeners : undefined} lifted={isDragging} />;
}

/** A drop target: `verdict` is what a drop of the lifted card would do here. `bare`: a lane head, without the ground of a cell. */
function DropSpot({ spot, verdict, over, bare = false, className = '', ...props }: ComponentProps<'div'> & { spot: Spot; verdict?: MoveTarget; over: boolean; bare?: boolean }) {
  const { setNodeRef } = useDroppable({ id: bare ? `lane\n${spot.lane}` : `${spot.lane ?? 'head'}\n${spot.status}`, data: spot });
  const look =
    verdict?.kind === 'refused'
      ? 'bg-canvas **:text-text-dim'
      : over && verdict && verdict.kind !== 'same'
        ? 'bg-inset outline-2 -outline-offset-2 outline-brand'
        : spot.lane === null || bare
          ? ''
          : 'bg-group';
  return <div ref={setNodeRef} data-verdict={verdict?.kind} data-over={over || undefined} className={`${className} ${look}`} {...props} />;
}

const KEYS: readonly InteractionId[] = ['board.column', 'board.across', 'board.ends', 'board.open', 'board.escape'];
/** The least the board takes, so a low window does not scroll the page. */
const LEAST = 240;
// In rem: the column heads that stick to the top, the least and the most width of a column and the gap between two columns.
const HEAD = 2.25;
const COLUMN = 15;
const WIDEST = 22;
const GAP = 0.5;

/**
 * The columns of the Board in one box that scrolls both ways, the column heads at its top, the lanes under them. Only the cards in
 * view are in the DOM, with the current and the open one; a cell keeps its full height. The board is one tab stop, the current card
 * or lane head; the arrows, Home and End move it, also to a card that was not drawn, and the focus stays on the item when the board
 * changes.
 */
export function BoardGrid({ columns: liveColumns, lanes: liveLanes, parentOf, menu, openId, onOpen, onShowAll, onMoveColumn, onHideColumn, archive, expanded, locked, picked, onEscape, movable, onMove, onSetStatus }: BoardGridProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const workflow = useWorkflow();
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState<Spot | null>(null);
    const columns = held?.columns ?? liveColumns;
  const lanes = held?.lanes ?? liveLanes;
  const boxRef = useRef<HTMLDivElement | null>(null);
  boxRef.current = box;
  const columnMenus = useColumnHeads(boxRef, columns.map(({ status }) => status.name), (name) => name, onMoveColumn, onHideColumn);
  // The column heads are one tab stop: the head the arrows were last on, else the first one.
  const [headStop, setHeadStop] = useState('');
  const headTab = columns.some(({ status }) => status.name === headStop) ? headStop : columns[0]?.status.name;
  const onHeadKey = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).dataset.columnHead;
    if (from === undefined || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || singleKeyOff(event)) return;
    const at = columns.findIndex(({ status }) => status.name === from);
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: columns.length - 1 }[arrowKey(event)];
    if (to === undefined) return;
    event.preventDefault();
    const name = columns[to]?.status.name;
    if (name !== undefined) box!.querySelector<HTMLElement>(`[data-column-head="${CSS.escape(name)}"]`)?.focus();
  };
  const room = useRoomBelow(box, LEAST);
  // The view of the box in rem: `step` counts the whole card pitches scrolled, so a scroll renders only when one has passed.
  const [view, setView] = useState(() => ({ step: 0, height: window.innerHeight / 16, width: 0 }));
  const rem = useRef(16);
  // How many columns lie outside to the left, the first one outside to the right (all columns: none does), and whether the board is
  // wider than its box.
  const [before, setBefore] = useState(0);
  const [beyond, setBeyond] = useState(Number.POSITIVE_INFINITY);
  const [wide, setWide] = useState(false);
  const heads = () => [...box!.querySelectorAll<HTMLElement>('[data-testid="board-head"]')];
  const readEdge = () => {
    const right = box!.scrollLeft + box!.clientWidth;
    const all = heads();
    const centre = (head: HTMLElement) => head.offsetLeft + head.offsetWidth / 2;
    setBefore(all.filter((head) => centre(head) < box!.scrollLeft).length);
    const at = all.findIndex((head) => centre(head) > right);
    setBeyond(at < 0 ? all.length : at);
    setWide(box!.scrollWidth > box!.clientWidth + 1);
  };
  const address = useRef('');
  address.current = window.location.search;
  const lastLeft = useRef(0);
  useLayoutEffect(() => {
    if (!box) return;
    const measure = () => {
      rem.current = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const height = box.clientHeight / rem.current;
      const width = box.clientWidth;
      const step = Math.floor(box.scrollTop / rem.current / PITCH);
      setView((now) => (now.height === height && now.width === width && now.step === step ? now : { height, width, step }));
      readEdge();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    // The content is laid out in rem: a change of the root font size shows in its size.
    observer.observe(box.firstElementChild!);
    measure();
    return () => observer.disconnect();
  }, [box]);

  // A lane starts open or folded when it first stands on the board; a later change of its cards never folds it under the reader.
  const starts = useRef(new Map<string, boolean>());
  /** What a drop of `row`, lifted in `lane`, would do on `spot`. */
  const verdictOf = (row: Row, lane: string, spot: Spot) => {
    const from = lanes.find(({ key }) => key === lane)!;
    return moveTarget(row, from, spot.lane === null ? from : lanes.find(({ key }) => key === spot.lane)!, workflow.status(spot.status), workflow);
  };
  const verdict = (spot: Spot) => (held ? verdictOf(held.row, held.lane, spot) : undefined);
  const isOver = (spot: Spot) => over !== null && over.lane === spot.lane && over.status === spot.status;
  if (!locked) for (const { key } of lanes) if (!starts.current.has(key)) starts.current.set(key, expanded.has(key));
  const folds = useFold(new Set([...starts.current].flatMap(([key, open]) => (open ? [key] : []))), locked);
  // The cells of lanes that show all their cards, as `lane\nstatus`.
  const [more, setMore] = useState<ReadonlySet<string>>(() => new Set());
  const cellId = (lane: string, status: string) => `${lane}\n${status}`;
  const cells = useMemo(() => lanes.map((lane) => lane.cells.map((cell, c) => shownRows(cell, more.has(cellId(lane.key, columns[c]!.status.name))))), [lanes, columns, more]);
  const isOpen = lanes.map((lane) => !lane.heading || locked || folds.expanded.has(lane.key));
  const layout = laneLayout(
    lanes.map((lane, l) => ({ open: isOpen[l]!, cells: lane.cells.map((cell, c) => ({ shown: cells[l]![c]!.length, foot: cell.rows.length > cell.cap })) })),
    HEAD
  );
  const ids = useMemo(() => cells.map((lane) => lane.map((rows) => rows.map((row) => row.id))), [cells]);
  const nav: NavLane[] = lanes.map((lane, l) => ({ head: lane.heading ? `#${lane.key}` : null, open: isOpen[l]!, cells: ids[l]! }));

  // Picked lanes that are all folded: the first one opens, as after a reload of the same address. A change of the items never
  // opens a lane a person folded.
  useEffect(() => {
    if (lanes[0]?.heading && !isOpen.some(Boolean)) folds.setOpen(lanes[0].key, true);
  }, [picked]);

  // Cards and lane heads are memoized, so a scroll step or a key renders only what changed. The menu entries of an item are made
  // once per `menu`, and a toggle keeps its identity per lane.
  const actionsOf = useMemo(() => {
    const made = new Map<Row, ReturnType<typeof menu>>();
    return (row: Row) => {
      let actions = made.get(row);
      if (!actions) made.set(row, (actions = menu(row)));
      return actions;
    };
  }, [menu]);
  const latestToggle = useRef((_key: string) => {});
  latestToggle.current = (key) => folds.setOpen(key, !folds.expanded.has(key));
  const toggles = useRef(new Map<string, () => void>());
  const toggleOf = (key: string) => {
    let toggle = toggles.current.get(key);
    if (!toggle) toggles.current.set(key, (toggle = () => latestToggle.current(key)));
    return toggle;
  };

  const focus = useBoardFocus(box, nav, openId);
  const { stop, setCurrent } = focus;
  // Back to a board that was left: the same place, once the box has its height.
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!box || room === null || restored.current) return;
    restored.current = true;
    const place = boardPlaces.get(address.current);
    if (!place) return;
    boardPlaces.delete(address.current);
    box.scrollTo(place.scroll ?? {});
    if (place.current) setCurrent(place.current);
  }, [box, room]);
  /** "Show all in the list": the board keeps its place, and `card` the focus, for the way back. */
  const showAll = (status: string, card?: string) => {
    boardPlaces.set(address.current, { scroll: { left: box!.scrollLeft, top: box!.scrollTop }, current: card });
    onShowAll(status);
  };
  const column = useRef(0);
  const onFocus = (event: FocusEvent) => {
    const key = focus.onFocus(event);
    // The column last used: the way out of a lane head.
    for (const lane of ids) {
      const at = key === undefined ? -1 : lane.findIndex((cell) => cell.includes(key));
      if (at >= 0) column.current = at;
    }
  };

  const go = (next: string) => {
    flushSync(() => setCurrent(next));
    const target = box && targetOf(box, next);
    target?.focus({ preventScroll: true });
    target?.closest('[data-board-key]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  /** Shift and an arrow: one shown column, in the own lane. */
  const shift = (id: string, step: 1 | -1, opener: HTMLElement) => {
    const lane = laneOfCard(lanes, id)!;
    const row = lane.cells.flatMap((cell) => cell.rows).find((each) => each.id === id)!;
    const status = nextColumn(columns, row.status, step);
    columnMenus.setSaid(status ? '' : `No column to the ${step > 0 ? 'right' : 'left'}.`);
    if (status) onMove({ card: row, patch: { status: status.name }, place: { lane: null }, seen: versionOf(row), opener });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const from = event.target as HTMLElement;
    if (held || !from.hasAttribute('data-board-target') || event.ctrlKey || event.metaKey || event.altKey || singleKeyOff(event)) return;
    const key = keyOf(from)!;
    const pressed = arrowKey(event);
    if (interaction('board.shift').keys!.includes(`Shift+${event.key}`) && event.shiftKey) {
      event.preventDefault();
      if (!key.startsWith('#') && !event.repeat) shift(key, event.key === 'ArrowRight' ? 1 : -1, from);
      return;
    }
    if (event.shiftKey) return;
    if (interaction('board.status').keys!.includes(event.key)) {
      event.preventDefault();
      const id = key.startsWith('#') ? lanes.find((lane) => `#${lane.key}` === key)?.heading?.item?.id : key;
      if (id && !event.repeat) onSetStatus(id, from);
      return;
    }
    // On a lane head left and right fold and unfold, never by a held key.
    if (key.startsWith('#') && interaction('board.fold').keys!.includes(pressed)) {
      event.preventDefault();
      if (!event.repeat) folds.setOpen(key.slice(1), pressed === 'ArrowRight');
      return;
    }
    const id = KEYS.find((entry) => interaction(entry).keys!.includes(pressed));
    if (!id) return;
    if (id === 'board.open') {
      // The button opens or folds by itself; a held key must not.
      if (event.repeat) event.preventDefault();
      return;
    }
    if (id === 'board.escape') {
      if (onEscape()) event.preventDefault();
      return;
    }
    event.preventDefault();
    const next = nextTarget(nav, key, pressed, column.current);
    if (next) go(next);
  };

  // The drawer takes room from the box: the open card stays in view.
  useEffect(() => {
    if (openId && box) box.querySelector(`[data-board-item="${CSS.escape(openId)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openId, box, view.width]);

  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(${COLUMN}rem, ${WIDEST}rem))` };
  const scrolled = view.step * PITCH;

  const sensors = useSensors(useSensor(CardSensor, { activationConstraint: { distance: 4 } }));
  // Only what a person sees takes a drop. The column heads stick, so their place is read at each move, not where they were.
  const collide: CollisionDetection = (args) => {
    const at = args.pointerCoordinates;
    const within = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return at!.x >= rect.left && at!.x <= rect.right && at!.y >= rect.top && at!.y <= rect.bottom;
    };
    if (!at || !box || !within(box)) return [];
    const head = heads().findIndex(within);
    return head < 0 ? pointerWithin(args).filter((hit) => !String(hit.id).startsWith(HEAD_SPOT)) : [{ id: `${HEAD_SPOT}${columns[head]!.status.name}` }];
  };
  const drop = () => {
    setHeld(null);
    setOver(null);
  };
  // Escape ends the drag and nothing else: the drawer and the search stay (the sensor cancels, this claims the press).
  const dragging = held !== null;
  useEffect(() => {
    if (!dragging) return;
    const claim = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault();
    };
    window.addEventListener('keydown', claim, true);
    return () => window.removeEventListener('keydown', claim, true);
  }, [dragging]);
  // The card in the hand and its line stay inside the window.
  const [hand, setHand] = useState({ width: 0, height: 0 });
  const measureHand = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setHand({ width: node.offsetWidth, height: node.offsetHeight }));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // Measured from where the card was lifted, as the overlay is placed: its node moves away with a scroll of the board.
  const inWindow: Modifier = ({ transform, active, activeNodeRect }) => {
    const from = active?.rect.current.initial ?? activeNodeRect;
    if (!from) return transform;
    const keep = (delta: number, start: number, length: number, room: number) => Math.max(EDGE - start, Math.min(delta, room - EDGE - length - start));
    const { clientWidth, clientHeight } = document.documentElement;
    return { ...transform, x: keep(transform.x, from.left, hand.width, clientWidth), y: keep(transform.y, from.top, hand.height, clientHeight) };
  };
  // A drag that ends without a drop: its card comes back into view, and takes the focus unless a drawer or a field has it.
  const settle = (id: string) =>
    requestAnimationFrame(() => {
      const target = box && targetOf(box, id);
      const at = document.activeElement;
      if (!at || at === document.body || box?.contains(at)) target?.focus({ preventScroll: true });
      target?.closest('[data-board-key]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  const name = (row: Row) => `“${row.title}”`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const { row } = cardOf(active);
      return `Picked up ${name(row)} from ${row.status}.`;
    },
    onDragOver: ({ active, over }) => {
      const spot = spotOf(over);
      if (!spot) return undefined;
      const { row, lane } = cardOf(active);
      const found = verdictOf(row, lane, spot);
      return `${name(row)} over ${spot.status}. ${found.kind === 'same' ? 'Its own column.' : found.text}`;
    },
    // At a drop on a target nothing is said here: the message, the banner or the dialog says what came of it.
    onDragEnd: ({ active, over }) => (over ? undefined : `${name(cardOf(active).row)} stays in ${cardOf(active).row.status}.`),
    onDragCancel: ({ active }) => `${name(cardOf(active).row)} stays in ${cardOf(active).row.status}.`
  };
  const handText = held && over ? verdict(over) : undefined;

  // A hint names the columns off one side and leads there. It floats in a lower corner: it takes no room, so nothing jumps, and it
  // covers no column head. For the pointer: the arrows of the board reach every column, and the focus stays where it is.
  const hint = (side: 'left' | 'right') => {
    const outside = side === 'left' ? columns.slice(0, before) : columns.slice(beyond);
    if (outside.length === 0) return null;
    const reveal = () => {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const left = side === 'left' ? 0 : heads()[beyond]!.offsetLeft - GAP * rem.current;
      box!.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
    };
    return (
      <>
        {/* About a gap wide, so it never reaches the marks of a column that is not cut; the heads lie above it. */}
        <div aria-hidden className={`pointer-events-none absolute inset-y-px z-30 w-3 from-canvas to-transparent ${side === 'left' ? 'left-px rounded-l-md bg-linear-to-r' : 'right-px rounded-r-md bg-linear-to-l'}`} />
        {/* Above the lane heads, which lie behind it at the left. */}
        <div className={`absolute bottom-2 z-40 rounded-md bg-canvas shadow-md ${side === 'left' ? 'left-2' : 'right-2'}`}>
          <Button appearance="outline" size="small" tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={reveal}>
            {side === 'left' && <Icon glyph={ChevronLeft} size="small" />}
            {outside.length > 2 ? `${outside.length} more columns` : outside.map(({ status, count }) => `${status.name} ${count}`).join(' · ')}
            {side === 'right' && <Icon glyph={ChevronRight} size="small" />}
          </Button>
        </div>
      </>
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      accessibility={{ announcements, screenReaderInstructions: { draggable: '' } }}
      onDragStart={({ active }) => {
        const { row, lane } = cardOf(active);
        setHeld({ row, lane, seen: versionOf(row), columns, lanes });
        setCurrent(row.id);
      }}
      onDragOver={({ over }) => setOver(spotOf(over) ?? null)}
      onDragCancel={({ active }) => {
        drop();
        settle(cardOf(active).row.id);
      }}
      onDragEnd={({ over }) => {
        const spot = spotOf(over);
        drop();
        if (!held || !box) return;
        if (!spot) return void settle(held.row.id);
        const found = verdictOf(held.row, held.lane, spot);
        const opener = targetOf(box, held.row.id) as HTMLElement;
        onMove({ card: held.row, patch: { status: spot.status }, place: { lane: spot.lane === held.lane ? null : spot.lane }, seen: held.seen, opener });
        // The card stands in its new column at once: it takes the focus there. A dialog takes it for itself.
        if (found.kind === 'write') requestAnimationFrame(() => go(held.row.id));
        else if (found.kind === 'same' || found.kind === 'refused') settle(held.row.id);
      }}
    >
    <section aria-label="Board">
      <Announce>{columnMenus.said}</Announce>
      <div className="relative">
      {hint('left')}
      {hint('right')}
      <div
        ref={setBox}
        data-board=""
        // The keys scroll what they reach above the floating hints.
        className={`overflow-auto rounded-md border border-border bg-canvas ${wide ? 'scroll-pb-10' : ''}`}
        style={{ height: room ?? '100dvh' }}
        onScroll={(event) => {
          const { scrollLeft: left, scrollTop: top } = event.currentTarget;
          const step = Math.floor(top / rem.current / PITCH);
          setView((now) => (now.step === step ? now : { ...now, step }));
          if (left !== lastLeft.current) {
            lastLeft.current = left;
            readEdge();
          }
        }}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={focus.onBlur}
      >
        {/* A wider board keeps room at its end, so the last card scrolls clear of the hints. */}
        <div className={`flex min-h-full flex-col px-1.5 ${wide ? 'pb-11' : 'pb-1.5'}`} style={{ minWidth: `${columns.length * COLUMN + (columns.length - 1) * GAP + 0.75}rem` }}>
          <div className="sticky top-0 z-40 grid shrink-0 items-stretch gap-x-2 bg-canvas" style={{ ...template, height: `${HEAD}rem` }} onKeyDown={onHeadKey}>
            {columns.map(({ status, count }, c) => {
              const spot = { lane: null, status: status.name };
              return (
                <DropSpot
                  key={status.name}
                  spot={spot}
                  verdict={verdict(spot)}
                  over={isOver(spot)}
                  data-testid="board-head"
                  className="flex min-w-0 items-stretch rounded-md"
                  title={status.known ? undefined : 'This status is not configured.'}
                >
                  <ColumnMenu
                    name={columnName(status.name, count)}
                    data-column-head={status.name}
                    // A long name is cut: the tooltip has it whole. An unknown status keeps the tooltip that says so.
                    title={status.known ? status.name : undefined}
                    tabIndex={status.name === headTab ? 0 : -1}
                    onFocus={() => setHeadStop(status.name)}
                    entries={() =>
                      columnEntries({
                        columns,
                        at: c,
                        move: columnMenus.move,
                        hide: columnMenus.hide,
                        onShowAll: showAll,
                        archive,
                        finished: status.archive && count > 0 ? columnRows(lanes, c) : undefined
                      })
                    }
                    className="h-full min-h-0 w-full shrink justify-between gap-2 px-2"
                  >
                    <span className="min-w-0 truncate">
                      <GroupLabel count={count}>
                        <StatusLabel status={status.name} dim={!status.known} decorative />
                      </GroupLabel>
                    </span>
                  </ColumnMenu>
                  {!status.known && <span className="sr-only">This status is not configured.</span>}
                </DropSpot>
              );
            })}
          </div>
          {lanes.map((lane, l) => {
            const { heading } = lane;
            const item = heading?.item;
            return (
              <div key={lane.key} className={heading ? 'shrink-0' : 'flex flex-1 flex-col'} style={heading && { marginBottom: `${LANE_GAP}rem` }}>
                {heading && (
                  <DropSpot bare spot={{ lane: lane.key, status: held?.row.status ?? '' }} verdict={held && lane.key !== held.lane ? verdict({ lane: lane.key, status: held.row.status }) : undefined} over={false}>
                    <LaneHead
                      heading={heading}
                      laneKey={lane.key}
                      open={isOpen[l]!}
                      tabbable={stop === `#${lane.key}`}
                      onToggle={toggleOf(lane.key)}
                      actions={item && actionsOf(item)}
                      current={item !== undefined && item.id === openId}
                      width={view.width - 16}
                    />
                  </DropSpot>
                )}
                {isOpen[l] && (
                  <div className={heading ? 'grid gap-x-2' : 'grid flex-1 gap-x-2'} style={heading ? { ...template, height: `${layout[l]!.height}rem` } : template}>
                    {columns.map(({ status }, c) => {
                      const rows = cells[l]![c]!;
                      const total = lane.cells[c]!.rows.length;
                      const pinned = [stop, openId, held?.row.id].map((id) => (id ? ids[l]![c]!.indexOf(id) : -1));
                      const spot = { lane: lane.key, status: status.name };
                      const id = cellId(lane.key, status.name);
                      const top = heading ? layout[l]!.cards : HEAD + CELL_PAD;
                      return (
                        <DropSpot key={status.name} spot={spot} verdict={verdict(spot)} over={isOver(spot)} data-testid="board-cell" className="min-w-0 rounded-md px-1.5" style={{ paddingTop: `${CELL_PAD}rem` }}>
                          {rows.length > 0 && (
                            <ul
                              aria-label={`${status.name}${heading ? ` in “${heading.label}”` : ''}, ${total} ${total === 1 ? 'card' : 'cards'}`}
                              className="relative"
                              style={{ height: `${rows.length * PITCH}rem` }}
                            >
                              {drawnIndices(visibleRange(top, rows.length, scrolled, view.height + PITCH), pinned).map((i) => {
                                const row = rows[i]!;
                                return (
                                  <DraggableCard
                                    key={row.id}
                                    lane={lane.key}
                                    movable={movable}
                                    row={row}
                                    parent={row.parentId === lane.key ? undefined : parentOf(row)}
                                    open={row.id === openId}
                                    tabbable={row.id === stop}
                                    actions={actionsOf(row)}
                                    onOpen={onOpen}
                                    index={i}
                                    of={rows.length}
                                    placed
                                  />
                                );
                              })}
                            </ul>
                          )}
                          {total > lane.cells[c]!.cap && (
                            <div className={heading ? 'flex h-11 items-center px-1' : 'flex flex-col items-start gap-1 px-1 py-2'}>
                              <BoardFoot
                                cell={`${status.name}${heading ? ` in “${heading.label}”` : ''}`}
                                shown={rows.length}
                                total={total}
                                open={more.has(id)}
                                onToggle={heading && (() => setMore((now) => new Set(now.has(id) ? [...now].filter((each) => each !== id) : [...now, id])))}
                                // Back returns here, the focus on the card above this line.
                                onShowAll={() => showAll(status.name, rows.at(-1)?.id)}
                              />
                            </div>
                          )}
                        </DropSpot>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      </div>
      {/* Last in the board, so a search for a card by its ID finds the one in its column first. */}
      <DragOverlay dropAnimation={null} modifiers={[inWindow]}>
        {held && (
          <div ref={measureHand} aria-hidden inert className="cursor-grabbing" data-testid="board-hand">
            <ul className="rounded-md shadow-lg">
              <BoardCard row={held.row} parent={held.row.parentId === held.lane ? undefined : parentOf(held.row)} open={false} tabbable={false} onOpen={onOpen} index={0} of={1} />
            </ul>
            {handText && handText.kind !== 'same' && (
              <div className="mt-1 w-fit max-w-full rounded-md border border-border-strong bg-canvas px-2 py-1 shadow-md">
                <Text variant="meta">{handText.text}</Text>
              </div>
            )}
          </div>
        )}
      </DragOverlay>
    </section>
    </DndContext>
  );
}
