import { BaseEdge, getBezierPath, Handle, MarkerType, Position, ReactFlow, useViewport, ViewportPortal, type ConnectionLineComponentProps, type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance } from '@xyflow/react';
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type Ref } from 'react';
import '@/styles/waves.css';
import { ItemCard, type ItemCardProps } from '@/components/item/item-card';
import { Text } from '@/components/ui/text';
import { useBlockedIds } from '@/lib/blocked';
import type { WaveEditing } from '@/lib/use-dependency-write';
import { useSnapshot } from '@/lib/use-items';
import { useWaveKeys, type WaveKey } from '@/lib/use-wave-keys';
import { arrowId, arrowsOf, blockedFromOutside, blockersOf, boardBounds, CARD, cardName, cardPosition, cardsOfPath, cutEdges, edgeName, FIRST_VIEW, fitView, gapPath, inRow, intoView, keptCard, LANE_PAD, loopEdges, loopsOf, MIN_ZOOM, move, pathArrows, walk, wavesOf, type Arrow, type Board, type WaveEdge } from '@/lib/waves';
import { useWorkflow } from '@/lib/workflow';

/** What the zoom buttons above the board call. */
export interface WaveCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
}

export interface WaveCanvasProps {
  /** Zoom in, zoom out and fit, for the buttons above the board. */
  ref?: Ref<WaveCanvasHandle>;
  /** The layout of the server. */
  board: Board;
  /** The title of the root: the canvas is named "Waves of <title>". */
  title: string;
  /** The height as a CSS length: the rest of the window. */
  height: string;
  /** The item open in the drawer. */
  openId: string | null;
  /** The root shown before this one: its card, or that of its ancestor, is the current one. */
  from: string | null;
  /** The IDs a search or filter matches; `null`: no filter. The other cards recede and stay in place. */
  matched: ReadonlySet<string> | null;
  /** Critical path is on. */
  critical: boolean;
  /** Redundant dependencies are drawn. */
  redundant: boolean;
  /** Opens a card in the drawer (click, Enter, Space). */
  onOpen: (id: string) => void;
  /** Shows the waves of a card with children (`o`). */
  onInto: (id: string) => void;
  /** Shows the waves of the parent (Backspace). */
  onUp: () => void;
  /** Switches Critical path (`c`). */
  onTogglePath: () => void;
  /** Escape: `true` when there was something to leave. */
  onEscape: () => boolean;
  /** Drawing and removing dependencies; none: the board only reads. */
  edit?: WaveEditing;
}

type CardNodeType = Node<ItemCardProps & { draw: boolean } & Record<string, unknown>, 'card'>;

function CardNode({ data }: NodeProps<CardNodeType>) {
  const { draw, ...card } = data;
  return (
    <>
      <Handle id="in" type="target" position={Position.Left} isConnectable={false} aria-hidden />
      <ItemCard {...card} />
      <Handle id="out" type="source" position={Position.Right} isConnectable={false} aria-hidden />
      {/* The handle a dependency is drawn from, by click or drag; `b` is the way without a pointer. */}
      {draw && <Handle id="draw" type="source" position={Position.Right} isConnectableEnd={false} className="lif-draw-handle" title={HANDLE_TITLE} aria-hidden />}
    </>
  );
}

/** An arrow along one row that would run behind the cards: it takes the gap below them (`gapPath`). */
function GapEdge({ id, sourceX, sourceY, targetX, targetY, data, style, markerEnd, interactionWidth }: EdgeProps<Edge<{ lane: number }, 'gap'>>) {
  return <BaseEdge id={id} path={gapPath(sourceX, sourceY, targetX, targetY, data!.lane)} style={style} markerEnd={markerEnd} interactionWidth={interactionWidth} />;
}

/**
 * The line from the middle of the handle to the pointer while dragging. The library reads the place of the canvas once, when the press starts; the
 * bar above may then take more lines and push the canvas down, so the pointer's end moves back by that much.
 */
function DragLine({ fromX, fromY, toX, toY, fromPosition, toPosition, connectionLineStyle, canvas, top }: ConnectionLineComponentProps & { canvas: HTMLElement; top: number }) {
  const { zoom } = useViewport();
  const shift = (canvas.getBoundingClientRect().top - top) / zoom;
  const [path] = getBezierPath({ sourceX: fromX, sourceY: fromY, sourcePosition: fromPosition, targetX: toX, targetY: toY - shift, targetPosition: toPosition });
  return <path d={path} fill="none" className="react-flow__connection-path" style={connectionLineStyle} />;
}

const HANDLE_TITLE = 'Draw a dependency: drag to the item that waits, or click, then that item';
/** How far the hit area of the handle stands out right of its card under a coarse pointer (styles/waves.css). */
const HANDLE_OUT = 44;

const NODE_TYPES = { card: CardNode };
const EDGE_TYPES = { gap: GapEdge };
const SIZE = { width: CARD.width, height: CARD.height };

// The library texts speak of moving and deleting; nothing points to them, and they say the truth all the same.
const HINT = 'Arrow keys move between cards. Enter opens the item. Question mark lists all keys.';
const ARIA = { 'node.a11yDescription.default': HINT, 'node.a11yDescription.keyboardDisabled': HINT, 'edge.a11yDescription.default': 'A dependency between two items.' };

const stroke = (color: string, width: number, dash?: string) => ({
  style: { stroke: color, strokeWidth: width, strokeDasharray: dash },
  markerEnd: { type: MarkerType.ArrowClosed, color, width: 12, height: 12, markerUnits: 'userSpaceOnUse' }
});

/** The link being aimed at or stored: not one of the board yet. */
const PREVIEW = { id: 'preview', className: 'lif-preview', domAttributes: { 'aria-hidden': true }, ariaRole: 'presentation' as const, interactionWidth: 0, zIndex: 1, ...stroke('var(--brand)', 2, '6 4') };

const cardOf = (from: EventTarget | null) => (from instanceof Element ? (from.closest('[data-wave-card]')?.getAttribute('data-wave-card') ?? null) : null);
/** The card under a point of the window. */
const cardAt = ({ clientX, clientY }: { clientX: number; clientY: number }) => cardOf(document.elementFromPoint(clientX, clientY));

/** The last value while `same` says the new one holds the same, so that what hangs on it is not built anew. */
function useSame<T>(next: T, same: (kept: T, next: T) => boolean): T {
  const kept = useRef(next);
  if (!same(kept.current, next)) kept.current = next;
  return kept.current;
}

const sameMap = <V,>(a: ReadonlyMap<string, V>, b: ReadonlyMap<string, V>) => a.size === b.size && [...a].every(([key, value]) => b.get(key) === value);
const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((value) => b.has(value));

/**
 * The Waves board: cards at the places the server gave them, an arrow from each blocker to the item that waits, a lane per wave.
 * It is one tab stop, the current card. It alone uses React Flow and is loaded on the first open of Waves.
 */
export function WaveCanvas({ ref, board, title, height, openId, from, matched, critical, redundant, onOpen, onInto, onUp, onTogglePath, onEscape, edit }: WaveCanvasProps) {
  const { rows } = useSnapshot();
  const blocked = useBlockedIds();
  const workflow = useWorkflow();
  const hintId = useId();
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const flow = useRef<ReactFlowInstance<CardNodeType> | null>(null);
  const size = () => ({ width: box?.clientWidth ?? 0, height: box?.clientHeight ?? 0 });

  // A layout that arrives while a pointer drags the board, or a link from a handle, waits for the drop.
  const [panning, setPanning] = useState(false);
  // Where the canvas stood when a drag from a handle started; `null`: none runs.
  const [linking, setLinking] = useState<number | null>(null);
  const [shown, setShown] = useState(board);
  if (shown !== board && !panning && linking === null) setShown(board);

  // What the cards take from the other rows of the store: the same object until it says something else about a card.
  const childCounts = useSame(
    useMemo(() => {
      const counts = new Map(shown.nodes.map((node) => [node.item.id, 0]));
      for (const row of rows.values()) if (row.parentId && counts.has(row.parentId)) counts.set(row.parentId, counts.get(row.parentId)! + 1);
      return counts;
    }, [shown, rows]),
    sameMap
  );
  const elsewhere = useSame(
    useMemo(() => blockedFromOutside(shown, rows, (status) => workflow.status(status).archive), [shown, rows, workflow]),
    sameSet
  );

  const [current, setCurrent] = useState(() => {
    const on = new Set(board.nodes.map((node) => node.item.id));
    if (openId && on.has(openId)) return openId;
    let id = from;
    for (let steps = 0; id && !on.has(id) && steps < 20; steps++) id = rows.get(id)?.parentId ?? null;
    return id && on.has(id) ? id : keptCard(undefined, board, null);
  });
  // A drag from a handle: the pointer aims, and the click that may end it on the handle is no second start. A ref as well as the
  // state above: the click of the release comes before the next render.
  const connecting = useRef(false);
  // Where the pointer was last: a board that pans by itself during a drag slides another card under it.
  const pointer = useRef({ clientX: 0, clientY: 0 });
  const [coarse] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [focused, setFocused] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

  /** Brings the card into view at the same zoom. */
  const reveal = useCallback(
    (id: string | null) => {
      const node = shown.nodes.find((entry) => entry.item.id === id);
      const instance = flow.current;
      if (!node || !instance || !box) return;
      const next = intoView(node, instance.getViewport(), { width: box.clientWidth, height: box.clientHeight }, coarse && edit?.editable ? HANDLE_OUT : 0);
      if (next) void instance.setViewport(next);
    },
    [shown, box, coarse, edit?.editable]
  );
  const focusCard = (id: string | null) => {
    if (!id) return;
    setCurrent(id);
    box?.querySelector<HTMLElement>(`[data-wave-card="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };

  // An opened drawer narrows the canvas: the open or focused card stays in view.
  const wanted = useRef<string | null>(null);
  wanted.current = openId ?? focused;
  const revealLatest = useRef(reveal);
  revealLatest.current = reveal;
  useEffect(() => {
    if (!box) return;
    // Only a new width: a bar above that takes more lines must not move the board under the pointer.
    let width = box.clientWidth;
    const observer = new ResizeObserver(() => {
      if (box.clientWidth === width) return;
      width = box.clientWidth;
      revealLatest.current(wanted.current);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);

  // A new layout: the focus stays on the same item; when it is gone, on the nearest card of its wave.
  const before = useRef(shown);
  useLayoutEffect(() => {
    if (before.current === shown) return;
    const next = keptCard(before.current, shown, current);
    before.current = shown;
    setCurrent(next);
    // The card that had the focus is gone with it: the page has the focus now.
    if (focused && (document.activeElement === document.body || cardOf(document.activeElement) === focused)) {
      // Unless the person has moved on in the meantime.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body || cardOf(document.activeElement) === focused) focusCard(next);
      });
    }
    // The card the person is on, also beside an open drawer: after drawing from the open card it is the one that waits.
    reveal((focused ? next : null) ?? openId);
  });

  const cut = useMemo(() => cutEdges(shown), [shown]);
  const loops = useMemo(() => loopEdges(shown), [shown]);
  // The cards of a refused loop: what would close it is marked like a loop in the files, and the critical path rests meanwhile.
  const refusedPath = edit?.loop;
  const refused = useMemo(() => (refusedPath ? cardsOfPath(shown, refusedPath.path, (id) => rows.get(id)?.parentId) : undefined), [shown, refusedPath, rows]);
  const marked = critical && !refused;
  const editable = !!edit?.editable;
  const baseNodes = useMemo(() => {
    const broken = new Set(loopsOf(shown).broken.flat());
    // Direct links: what only items inside two cards say does not count.
    const waitsFor = new Map<string, number>();
    const blocks = new Map<string, number>();
    for (const edge of shown.edges) {
      if (edge.lifted) continue;
      waitsFor.set(edge.to, (waitsFor.get(edge.to) ?? 0) + 1);
      blocks.set(edge.from, (blocks.get(edge.from) ?? 0) + 1);
    }
    return wavesOf(shown).flatMap((wave) =>
      wave.nodes.map((node): CardNodeType => {
        const { id, status } = node.item;
        const outside = blocked.has(id) && elsewhere.has(id);
        const onPath = marked && node.critical;
        const matches = !matched || matched.has(id);
        const open = openId === id;
        const inLoop = broken.has(id);
        const back = !inLoop && refused?.includes(id) ? refusedPath!.back : undefined;
        const loop = inLoop || !!back;
        return {
          id,
          type: 'card',
          position: cardPosition(node),
          ...SIZE,
          measured: SIZE,
          data: { item: node.item, childCount: childCounts.get(id), outside, open, critical: onPath, loop, filtered: !matches, dim: workflow.status(status).archive, draw: editable },
          ariaRole: 'button',
          ariaLabel: cardName(node, { wave: wave.loose ? 'Not linked' : wave.title, waitsFor: waitsFor.get(id) ?? 0, blocks: blocks.get(id) ?? 0, critical: onPath, loop: inLoop, back, outside, matches }),
          // The attributes of the node are the button of the card: nothing sits inside another button.
          domAttributes: { tabIndex: -1, 'data-wave-card': id, 'aria-roledescription': 'card', 'aria-describedby': hintId, 'aria-current': open || undefined } as CardNodeType['domAttributes']
        };
      })
    );
  }, [shown, blocked, elsewhere, workflow, marked, refused, refusedPath, matched, openId, childCounts, hintId, editable]);
  // The two cards of the arrow being drawn or selected are picked. While drawing, each card the blocker waits for recedes, as a
  // link to it would close a loop.
  const drawingFrom = edit?.drawing?.from;
  const first = drawingFrom ?? edit?.selected?.from;
  const second = drawingFrom ? edit?.drawing?.over : edit?.selected?.to;
  const closing = useMemo(() => (drawingFrom ? blockersOf(shown, drawingFrom) : undefined), [shown, drawingFrom]);
  // Only the current card is a tab stop; the others keep their object, so 300 cards are not drawn anew for one move.
  const nodes = useMemo(
    () =>
      baseNodes.map((node) => {
        const picked = node.id === first || node.id === second;
        const loop = !!closing?.has(node.id);
        const tab = node.id === current;
        if (!picked && !loop && !tab) return node;
        return {
          ...node,
          data: picked || loop ? { ...node.data, picked, wouldLoop: loop, filtered: node.data.filtered || loop } : node.data,
          ariaLabel: loop ? `${node.ariaLabel}, would make a loop` : node.ariaLabel,
          domAttributes: tab ? { ...node.domAttributes, tabIndex: 0 } : node.domAttributes
        };
      }),
    [baseNodes, current, first, second, closing]
  );

  const hot = hovered ?? focused;
  const selectedId = edit?.selected ? arrowId(edit.selected) : undefined;
  const baseEdges = useMemo(() => {
    const byId = new Map(shown.nodes.map((node) => [node.item.id, node]));
    const titleOf = (id: string) => byId.get(id)?.item.title ?? id;
    // A link the server cut to break a cycle is hidden like a redundant one, but it says something no other link does.
    const redundantLink = (edge: WaveEdge) => edge.hidden && !cut.has(edge);
    const closed = refused ? pathArrows(shown, refused) : undefined;
    const look = (edge: WaveEdge, own: boolean) => {
      const dash = redundantLink(edge) ? '6 4' : edge.lifted ? '2 4' : undefined;
      if (arrowId(edge) === selectedId) return stroke('var(--text)', 4, dash);
      if (loops.has(edge) || closed?.has(edge)) return stroke('var(--status-danger)', 3, '8 4');
      if (marked && edge.critical) return stroke('var(--brand)', 3, dash);
      return own ? stroke('var(--text)', 2, dash) : stroke('var(--border-strong)', 1.5, dash);
    };
    // A redundant arrow that is hidden is drawn while it is selected or part of a refused loop.
    return shown.edges
      .filter((edge) => redundant || !redundantLink(edge) || arrowId(edge) === selectedId || closed?.has(edge))
      .map((edge) => {
        const source = byId.get(edge.from)!;
        const id = arrowId(edge);
        const base: Edge = {
          id,
          source: edge.from,
          target: edge.to,
          sourceHandle: 'out',
          targetHandle: 'in',
          // The lane by the wave of the blocker: arrows from neighbouring waves do not lie on each other.
          ...(inRow(source, byId.get(edge.to)!) && { type: 'gap', data: { lane: source.column % 3 } }),
          ariaLabel: edgeName(edge, titleOf, loops.has(edge) ? 'loop' : redundantLink(edge) ? 'redundant' : undefined),
          ariaRole: 'button',
          domAttributes: { tabIndex: -1, 'aria-roledescription': 'dependency' },
          zIndex: id === selectedId ? 1 : 0,
          // The hit area of the arrow, at full size.
          interactionWidth: coarse ? 44 : 20,
          ...look(edge, false)
        };
        return { base, own: { ...base, ...look(edge, true) } };
      });
  }, [shown, cut, loops, marked, redundant, refused, selectedId, coarse]);
  // While a drag runs, the library draws the line to the pointer.
  const preview = linking === null ? edit?.preview : undefined;
  // The arrows of the focused or hovered card stand out, also where they run behind another card.
  const edges = useMemo(() => {
    const drawn = baseEdges.map(({ base, own }) => (base.source === hot || base.target === hot ? own : base));
    if (!preview || drawn.some((edge) => edge.id === arrowId(preview))) return drawn;
    const [source, target] = [preview.from, preview.to].map((id) => shown.nodes.find((node) => node.item.id === id));
    // Only to the next column does the curve stay clear of the cards; every other way goes through the gaps between them.
    const gap = source && target && target.column !== source.column + 1 && { type: 'gap', data: { lane: source.column % 3 } };
    return [...drawn, { ...PREVIEW, ...gap, source: preview.from, target: preview.to, sourceHandle: 'out', targetHandle: 'in' }];
  }, [baseEdges, hot, shown, preview?.from, preview?.to]);
  const dragLine = useMemo(
    () => (box && linking !== null ? (props: ConnectionLineComponentProps) => <DragLine {...props} canvas={box} top={linking} /> : undefined),
    [box, linking]
  );

  const lanes = useMemo(() => wavesOf(shown), [shown]);
  const bounds = boardBounds(shown);

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => void flow.current?.zoomIn(),
      zoomOut: () => void flow.current?.zoomOut(),
      fit: () => void flow.current?.setViewport(fitView(shown, size()))
    }),
    [shown, box] // eslint-disable-line react-hooks/exhaustive-deps -- `size` reads `box`
  );

  /** The focus goes to an arrow once it is drawn: a hidden one appears with the selection. */
  const focusArrow = (arrow: Arrow) =>
    requestAnimationFrame(() => box?.querySelector<SVGElement>(`.react-flow__edge[data-id="${CSS.escape(arrowId(arrow))}"]`)?.focus({ preventScroll: true }));

  useWaveKeys(box, (id: WaveKey, key, at) => {
    const drawing = edit?.drawing;
    // On an arrow, a move or a walk starts from the card its walk began at.
    const here = at === 'arrow' && edit?.selected ? edit.selected.card : current;
    switch (id) {
      case 'waves.wave':
      case 'waves.across':
      case 'waves.ends':
        if (!here) return false;
        // The first key from the page lands on the current card.
        focusCard(at === 'arrow' || focused || key === 'Home' || key === 'End' ? move(shown, here, key) : here);
        return true;
      case 'waves.open':
        if (at === 'arrow') document.querySelector<HTMLElement>('[data-dependency-bar] [data-bar-primary]')?.focus();
        else if (!current) return false;
        else if (drawing) edit.pick(drawing.over ?? drawing.from);
        else onOpen(current);
        return true;
      case 'waves.into':
        if (drawing) return true;
        if (!current || !childCounts.get(current)) return false;
        onInto(current);
        return true;
      case 'waves.draw':
        if (!edit || at === 'arrow' || !current) return false;
        if (drawing) edit.pick(drawing.over ?? drawing.from);
        else {
          focusCard(current);
          edit.start(current);
        }
        return true;
      case 'waves.arrow-previous':
      case 'waves.arrow-next': {
        if (!edit || !here) return false;
        if (drawing) return true;
        const next = walk(arrowsOf(shown, here), at === 'arrow' ? edit.selected : null, id === 'waves.arrow-next' ? 1 : -1);
        if (next) {
          edit.select(next, here);
          focusArrow(next);
        }
        return true;
      }
      case 'waves.remove':
        if (!edit?.selected || at !== 'arrow') return false;
        edit.remove();
        return true;
      case 'waves.parent':
        if (!drawing) onUp();
        return true;
      case 'waves.fit':
        void flow.current?.setViewport(fitView(shown, size()));
        return true;
      case 'waves.path':
        onTogglePath();
        return true;
      case 'waves.escape':
        // From elsewhere (a field, the drawer) only what stands on the board ends: the search and the drawer are not its to take.
        return !!edit?.escape() || (at !== 'elsewhere' && onEscape());
    }
  });

  /** While a drag runs, the card under the pointer is the target. */
  const aim = () => {
    if (connecting.current) edit?.point(cardAt(pointer.current));
  };

  const onFocus = (event: FocusEvent) => {
    const id = cardOf(event.target);
    if (!id) return;
    setCurrent(id);
    setFocused(id);
    // The card with the focus is the one aimed at while drawing; else the person has left the arrow.
    if (edit?.drawing) edit.point(id);
    else edit?.select(null);
    // A click keeps the board where it is: moving it under the pointer would lose the click.
    if (event.target.matches(':focus-visible')) reveal(id);
  };

  return (
    <div
      ref={setBox}
      data-testid="wave-canvas"
      style={{ height }}
      onPointerMove={(event) => {
        pointer.current = event;
        aim();
      }}
      className="relative overflow-hidden rounded-md border border-border bg-canvas"
      onFocus={onFocus}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
      }}
    >
      <ReactFlow<CardNodeType>
        aria-label={`Waves of ${title}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onInit={(instance) => {
          flow.current = instance;
          void instance.setViewport(FIRST_VIEW).then(() => {
            // The open card, after a way up or down inside Waves the one the person came from.
            reveal(openId ?? (from !== null ? current : null));
            // There the card takes the focus the removed button or card had.
            if (from !== null && document.activeElement === document.body) requestAnimationFrame(() => focusCard(current));
          });
        }}
        nodesDraggable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panActivationKeyCode={null}
        autoPanOnNodeFocus={false}
        zoomOnDoubleClick={false}
        panOnScroll
        minZoom={MIN_ZOOM}
        maxZoom={2}
        ariaLabelConfig={ARIA}
        connectOnClick={false}
        connectionDragThreshold={4}
        connectionLineStyle={{ stroke: 'var(--brand)', strokeWidth: 2, strokeDasharray: '6 4' }}
        connectionLineComponent={dragLine}
        onConnectStart={(_, { nodeId }) => {
          if (!nodeId) return;
          connecting.current = true;
          setLinking(box!.getBoundingClientRect().top);
          edit?.start(nodeId);
        }}
        onConnectEnd={(event) => {
          setLinking(null);
          // The click of the same release still sees the drag.
          setTimeout(() => (connecting.current = false));
          // Escape during the drag ended the mode: the drop then does nothing.
          if (!edit?.drawing) return;
          const card = cardAt('changedTouches' in event ? event.changedTouches[0]! : event);
          if (card) edit.pick(card);
          else edit.cancel();
        }}
        onNodeClick={(event, node) => {
          if (connecting.current) return;
          setCurrent(node.id);
          if (edit?.drawing) edit.pick(node.id);
          else if ((event.target as Element).closest('.lif-draw-handle')) edit?.start(node.id);
          else onOpen(node.id);
        }}
        onEdgeClick={(_, edge) => {
          if (!edit || edit.drawing || edge.id === PREVIEW.id) return;
          const arrow = { from: edge.source, to: edge.target };
          edit.select(arrow);
          focusArrow(arrow);
        }}
        onPaneClick={() => (edit?.drawing ? edit.cancel() : edit?.select(null))}
        onNodeMouseEnter={(_, node) => setHovered(node.id)}
        // A move of the pointer aims, not a board that slides under one at rest.
        onNodeMouseMove={(_, node) => edit?.drawing && edit.point(node.id)}
        onNodeMouseLeave={() => {
          setHovered(null);
          // The card the pointer only crossed is no target any more: the focused card is, if there is one.
          if (edit?.drawing && !connecting.current) edit.point(focused);
        }}
        onMoveStart={(event) => {
          if (event && event.type !== 'wheel') setPanning(true);
        }}
        // The library calls before the board is drawn at its new place: aim in the next frame.
        onMove={() => connecting.current && requestAnimationFrame(aim)}
        onMoveEnd={() => setPanning(false)}
      >
        <ViewportPortal>
          {lanes.map((wave) => (
            <div
              key={wave.column}
              aria-hidden
              data-lane={wave.column}
              className="absolute top-0 left-0 rounded-md bg-shell"
              style={{ transform: `translateX(${wave.column * CARD.pitchX - LANE_PAD}px)`, width: CARD.width + 2 * LANE_PAD, height: bounds.height, zIndex: -1 }}
            >
              <div className="flex h-10 items-center justify-between px-3">
                <Text variant="label">{wave.title}</Text>
                <Text variant="meta">{wave.nodes.length}</Text>
              </div>
            </div>
          ))}
        </ViewportPortal>
      </ReactFlow>
      <span id={hintId} className="sr-only">
        {HINT}
      </span>
    </div>
  );
}
