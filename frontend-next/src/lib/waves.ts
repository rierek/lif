// The Waves board as the page reads it. The server lays out (column, row, hidden, critical); nothing here moves a card.
import type { WavesQuery } from '@/graphql/waves/generated';

export type Board = WavesQuery['waves'];
export type WaveNode = Board['nodes'][number];
export type WaveEdge = Board['edges'][number];

/** The geometry in px: a card, the distance from one column or row to the next, and the head of a wave above row 0. */
export const CARD = { width: 240, height: 80, pitchX: 304, pitchY: 96, head: 40 } as const;
/** How far a lane reaches left and right of its cards. */
export const LANE_PAD = 12;

export const cardPosition = ({ column, row }: Pick<WaveNode, 'column' | 'row'>) => ({ x: column * CARD.pitchX, y: CARD.head + row * CARD.pitchY });

/** Column 0 holds the children without a link and without a manual order (pkg/waves/layout.go): then one of its cards has neither. */
export function hasLoose({ nodes, edges }: Board): boolean {
  const linked = new Set(edges.flatMap((edge) => [edge.from, edge.to]));
  return nodes.some((node) => node.column === 0 && !node.item.order && !linked.has(node.item.id));
}

export interface Wave {
  column: number;
  /** The column of the children without a link and an order. */
  loose: boolean;
  /** "Wave 1" for the first column of linked children, or "Not linked". */
  title: string;
  nodes: WaveNode[];
}

/** The columns from left to right, each in row order (the order the server sends). */
export function wavesOf(board: Board): Wave[] {
  const loose = hasLoose(board);
  const columns = new Map<number, WaveNode[]>();
  for (const node of board.nodes) {
    const column = columns.get(node.column);
    if (column) column.push(node);
    else columns.set(node.column, [node]);
  }
  return [...columns]
    .sort(([a], [b]) => a - b)
    .map(([column, nodes]) => ({ column, loose: loose && column === 0, title: loose && column === 0 ? 'Not linked' : `Wave ${loose ? column : column + 1}`, nodes }));
}

/** The links the server hid to break a cycle: hidden, and not running to the right. Every other hidden link is redundant. */
export function cutEdges({ nodes, edges }: Board): Set<WaveEdge> {
  const column = new Map(nodes.map((node) => [node.item.id, node.column]));
  return new Set(edges.filter((edge) => edge.hidden && column.get(edge.to)! <= column.get(edge.from)!));
}

/** How many links another chain already says: the hidden ones that break no cycle. */
export const redundantCount = (board: Board) => board.edges.filter((edge) => edge.hidden).length - cutEdges(board).size;

/** The line beside the root: "4 waves · 1 redundant", or "No dependencies yet". */
export function summary(board: Board): string {
  if (board.edges.length === 0) return 'No dependencies yet';
  const waves = wavesOf(board).filter((wave) => !wave.loose).length;
  const redundant = redundantCount(board);
  return `${waves} ${waves === 1 ? 'wave' : 'waves'}${redundant ? ` · ${redundant} redundant` : ''}`;
}

/** The sets of two cards or more that all reach each other over `edges` (strongly connected). Cards and sets are in board order. */
function cyclesOf(nodes: readonly WaveNode[], edges: readonly WaveEdge[]): string[][] {
  const next = new Map<string, string[]>();
  for (const { from, to } of edges) {
    const list = next.get(from);
    if (list) list.push(to);
    else next.set(from, [to]);
  }
  // Tarjan: the second number of a card is the earliest one still on the stack that it reaches.
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const stacked = new Set<string>();
  const group = new Map<string, number>();
  let groups = 0;
  const visit = (id: string) => {
    index.set(id, index.size);
    low.set(id, index.get(id)!);
    stack.push(id);
    stacked.add(id);
    for (const to of next.get(id) ?? []) {
      if (!index.has(to)) {
        visit(to);
        low.set(id, Math.min(low.get(id)!, low.get(to)!));
      } else if (stacked.has(to)) low.set(id, Math.min(low.get(id)!, index.get(to)!));
    }
    if (low.get(id) !== index.get(id)) return;
    const members = stack.splice(stack.indexOf(id));
    for (const member of members) stacked.delete(member);
    if (members.length > 1) {
      for (const member of members) group.set(member, groups);
      groups++;
    }
  };
  for (const node of nodes) if (!index.has(node.item.id)) visit(node.item.id);
  const loops = new Map<number, string[]>();
  for (const { item } of nodes) {
    const at = group.get(item.id);
    if (at === undefined) continue;
    const loop = loops.get(at);
    if (loop) loop.push(item.id);
    else loops.set(at, [item.id]);
  }
  return [...loops.values()];
}

export interface Loops {
  /** Cards that block each other over direct links: an error, one of those links has to go. */
  broken: string[][];
  /**
   * Cards that wait for each other only with the help of a lifted link: items inside them take turns. The plan can be valid, so no
   * link of theirs is wrong.
   */
  mutual: string[][];
}

export function loopsOf({ nodes, edges }: Board): Loops {
  const broken = cyclesOf(
    nodes,
    edges.filter((edge) => !edge.lifted)
  );
  // A broken loop lies inside one of the sets over all links; the same size then says the same set.
  const mutual = cyclesOf(nodes, edges).filter((cycle) => !broken.some((loop) => loop.length === cycle.length && loop[0] === cycle[0]));
  return { broken, mutual };
}

/** The arrows of a broken loop that run backward: the ones drawn as the error. */
export function loopEdges(board: Board): Set<WaveEdge> {
  const { broken } = loopsOf(board);
  return new Set([...cutEdges(board)].filter((edge) => !edge.lifted && broken.some((loop) => loop.includes(edge.from) && loop.includes(edge.to))));
}

/** Two items or more by name: “A”, “B” and “C”; from the fourth on "and n more". */
function named(titles: readonly string[]): string {
  const names = titles.slice(0, 3).map((title) => `“${title}”`);
  const last = titles.length > 3 ? `${titles.length - 3} more` : names.pop()!;
  return `${names.join(', ')} and ${last}`;
}

/** What the warning says about a broken loop: its items and the way out. */
export const loopWarning = (titles: readonly string[]) => `${named(titles)} block each other in a loop. Remove one of these links.`;

/** What the line above the board says about cards that wait for each other through their items. It advises nothing. */
export const mutualNote = (titles: readonly string[]) => `Items inside ${named(titles)} wait for each other.`;

interface Linked {
  id: string;
  parentId?: string | null;
  status: string;
  blockedByIds: readonly string[];
  blockingIds: readonly string[];
}

/**
 * The cards with an unfinished blocker outside the board: a blocker of the card, or of an item above the board, that is neither a
 * card nor inside one. `rows` holds the items; a card the store does not hold (an archived one) counts with its own links.
 */
export function blockedFromOutside({ nodes }: Board, rows: ReadonlyMap<string, Linked>, finished: (status: string) => boolean): Set<string> {
  const cards = new Map<string, Linked>(nodes.map((node) => [node.item.id, node.item]));
  const find = (id: string) => rows.get(id) ?? cards.get(id);
  /** The item and the items above it; the set ends a parent cycle in the files. */
  const chain = (id: string | null | undefined) => {
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      id = find(id)?.parentId;
    }
    return seen;
  };
  const above = chain(nodes[0]?.item.parentId);
  const out = new Set<string>();
  let all = false;
  const link = (from: string, to: string) => {
    if (!cards.has(to) && !above.has(to)) return;
    const blocker = find(from);
    if (!blocker || finished(blocker.status) || [...chain(from)].some((id) => cards.has(id))) return;
    if (cards.has(to)) out.add(to);
    else all = true;
  };
  for (const items of [rows.values(), [...cards.values()].filter((card) => !rows.has(card.id))]) {
    for (const item of items) {
      for (const from of item.blockedByIds) link(from, item.id);
      for (const to of item.blockingIds) link(item.id, to);
    }
  }
  return all ? new Set(cards.keys()) : out;
}

/** An arrow along one row that jumps over a wave or runs backward: it goes through the gap below its row, not behind the cards. */
export const inRow = (from: Pick<WaveNode, 'column' | 'row'>, to: Pick<WaveNode, 'column' | 'row'>) =>
  from.row === to.row && (to.column > from.column + 1 || to.column <= from.column);

/**
 * The SVG path of an arrow from the right side of one card (`sx`, `sy`) to the left side of another (`tx`, `ty`) that crosses no
 * card: down into the gap below the source row, along it, and in the gap before the target's column up or down to the target.
 * `lane` (0 to 2) sets the arrows of one gap apart.
 */
export function gapPath(sx: number, sy: number, tx: number, ty: number, lane: number): string {
  const r = 8;
  const out = sx + 12;
  const into = tx - 20;
  const gap = sy + CARD.height / 2 + 4 + lane * 4;
  const step = into > out ? r : -r;
  const turn = ty > gap ? r : -r;
  return (
    `M${sx},${sy} H${out - r} Q${out},${sy} ${out},${sy + r} V${gap - r} Q${out},${gap} ${out + step},${gap}` +
    ` H${into - step} Q${into},${gap} ${into},${gap + turn} V${ty - turn} Q${into},${ty} ${into + r},${ty} H${tx}`
  );
}

/** The node of `column` whose row is nearest to `row`; of two as near, the upper one. */
function nearest(board: Board, column: number, row: number): WaveNode | undefined {
  let best: WaveNode | undefined;
  for (const node of board.nodes) if (node.column === column && (!best || Math.abs(node.row - row) < Math.abs(best.row - row))) best = node;
  return best;
}

/** The card an arrow, Home or End key leads to from card `id`, as `wavesMove` of the TUI; `id` when there is none that way. */
export function move(board: Board, id: string, key: string): string {
  const at = board.nodes.findIndex((node) => node.item.id === id);
  const node = board.nodes[at];
  if (key === 'Home') return board.nodes[0]?.item.id ?? id;
  if (key === 'End') return board.nodes.at(-1)?.item.id ?? id;
  if (!node) return id;
  if (key === 'ArrowUp' || key === 'ArrowDown') {
    const next = board.nodes[at + (key === 'ArrowUp' ? -1 : 1)];
    return next?.column === node.column ? next.item.id : id;
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') return nearest(board, node.column + (key === 'ArrowLeft' ? -1 : 1), node.row)?.item.id ?? id;
  return id;
}

/** The card that holds the focus after a new layout: `id` while it is there, else the nearest of its wave, else the first. */
export function keptCard(before: Board | undefined, board: Board, id: string | null): string | null {
  if (id !== null && board.nodes.some((node) => node.item.id === id)) return id;
  const was = before?.nodes.find((node) => node.item.id === id);
  return (was && nearest(board, was.column, was.row)?.item.id) ?? board.nodes[0]?.item.id ?? null;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

interface Pane {
  width: number;
  height: number;
}

const EDGE = 16;
export const MIN_ZOOM = 0.05;

/** The lanes of the board in board coordinates. */
export function boardBounds({ nodes }: Board) {
  const columns = nodes.reduce((most, node) => Math.max(most, node.column + 1), 0);
  const rows = nodes.reduce((most, node) => Math.max(most, node.row + 1), 0);
  return { x: -LANE_PAD, y: 0, width: columns * CARD.pitchX - (CARD.pitchX - CARD.width) + 2 * LANE_PAD, height: CARD.head + rows * CARD.pitchY };
}

/** The whole board in the middle of the pane, at most at full size. */
export function fitView(board: Board, pane: Pane): Viewport {
  const bounds = boardBounds(board);
  const zoom = Math.max(MIN_ZOOM, Math.min(1, (pane.width - 2 * EDGE) / bounds.width, (pane.height - 2 * EDGE) / bounds.height));
  return { zoom, x: (pane.width - bounds.width * zoom) / 2 - bounds.x * zoom, y: (pane.height - bounds.height * zoom) / 2 - bounds.y * zoom };
}

/** The first look at a board: its top left corner at full size, so the text is read; Fit shows the whole board. */
export const FIRST_VIEW: Viewport = { x: EDGE + LANE_PAD, y: EDGE, zoom: 1 };

/**
 * The view that brings a card into the pane at the same zoom: an axis on which the card is cut centres it, the other stays where it
 * is. `null` while the whole card shows. `overhang`: what stands right of the card and counts as part of it (the draw handle).
 * Where the two do not fit, the card stands at the left edge: whole, with as much of the rest as there is room for.
 */
export function intoView(node: Pick<WaveNode, 'column' | 'row'>, { x, y, zoom }: Viewport, pane: Pane, overhang = 0): Viewport | null {
  const at = cardPosition(node);
  // Centred, but its start never out of the pane.
  const axis = (offset: number, start: number, length: number, room: number) =>
    start * zoom + offset >= 0 && (start + length) * zoom + offset <= room ? offset : Math.max(room / 2 - (start + length / 2) * zoom, -start * zoom);
  const next = { zoom, x: axis(x, at.x, CARD.width + overhang, pane.width), y: axis(y, at.y, CARD.height, pane.height) };
  return next.x === x && next.y === y ? null : next;
}

/** A link of the board, from the blocker to the item that waits. */
export interface Arrow {
  from: string;
  to: string;
}

export const arrowId = ({ from, to }: Arrow) => `${from}>${to}`;

/** The cards `id` waits for, directly or not, over all arrows: a link from `id` to one of them would close a loop. */
export function blockersOf({ edges }: Board, id: string): Set<string> {
  const found = new Set<string>();
  const next = [id];
  while (next.length > 0) {
    const to = next.pop()!;
    for (const edge of edges) {
      if (edge.to !== to || edge.from === id || found.has(edge.from)) continue;
      found.add(edge.from);
      next.push(edge.from);
    }
  }
  return found;
}

/** The arrows of card `id` in the order of a walk: into it by the row of the blocker, then out of it by the row of the target. */
export function arrowsOf({ nodes, edges }: Board, id: string): WaveEdge[] {
  const at = new Map(nodes.map((node) => [node.item.id, node]));
  const by = (end: 'from' | 'to') => (a: WaveEdge, b: WaveEdge) => at.get(a[end])!.row - at.get(b[end])!.row || at.get(a[end])!.column - at.get(b[end])!.column;
  return [...edges.filter((edge) => edge.to === id).sort(by('from')), ...edges.filter((edge) => edge.from === id).sort(by('to'))];
}

/** The arrow one `step` on from `at` in a walk, round at the ends; from none of them the first, or the last on the way back. */
export function walk(arrows: readonly WaveEdge[], at: Arrow | null, step: 1 | -1): WaveEdge | undefined {
  const index = arrows.findIndex((edge) => edge.from === at?.from && edge.to === at.to);
  if (index < 0) return arrows.at(step === 1 ? 0 : -1);
  return arrows[(index + step + arrows.length) % arrows.length];
}

/** The arrows of the board between two items that follow each other in the path of a refused loop, whichever way they run. */
export function pathArrows({ edges }: Board, path: readonly string[]): Set<WaveEdge> {
  const pairs = new Set(path.slice(1).flatMap((id, at) => [arrowId({ from: path[at]!, to: id }), arrowId({ from: id, to: path[at]! })]));
  return new Set(edges.filter((edge) => pairs.has(arrowId(edge))));
}

/** The path of a refused loop on the board: each item as the card that holds it; one inside no card stays as it is. */
export function cardsOfPath({ nodes }: Board, path: readonly string[], parentOf: (id: string) => string | null | undefined): string[] {
  const on = new Set(nodes.map((node) => node.item.id));
  return path.map((id) => {
    const seen = new Set<string>();
    for (let at: string | null | undefined = id; at && !seen.has(at); at = parentOf(at)) {
      if (on.has(at)) return at;
      seen.add(at);
    }
    return id;
  });
}

/** What a card says to a screen reader: the card, its wave, its direct links and what marks it. */
export function cardName(node: WaveNode, facts: { wave: string; waitsFor: number; blocks: number; critical: boolean; loop: boolean; back?: string; outside: boolean; matches: boolean }): string {
  const { id, title, status } = node.item;
  const marks = [facts.critical && 'critical path', facts.loop && 'in a loop', facts.back && `on the way back to “${facts.back}”`, facts.outside && 'blocked from outside', !facts.matches && 'does not match the filter'].filter(Boolean);
  return [`${id}: ${title} (${status})`, facts.wave.toLowerCase(), `waits for ${facts.waitsFor}`, `blocks ${facts.blocks}`, ...marks].join(', ');
}

/** What an arrow says: "A blocks B", and why it is drawn differently. */
export function edgeName(edge: WaveEdge, title: (id: string) => string, mark?: 'loop' | 'redundant'): string {
  const why = mark === 'loop' ? ', closes a loop' : mark === 'redundant' ? ', redundant' : '';
  return `${title(edge.from)} blocks ${title(edge.to)}${why}${edge.lifted ? ', through items inside them' : ''}`;
}
