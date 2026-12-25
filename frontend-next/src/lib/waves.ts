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

const columnsById = (board: Board) => new Map(board.nodes.map((node) => [node.item.id, node.column]));

/** The links that close a loop: hidden, and not running to the right. Every other hidden link is redundant. */
export function loopEdges(board: Board): Set<WaveEdge> {
  const column = columnsById(board);
  return new Set(board.edges.filter((edge) => edge.hidden && column.get(edge.to)! <= column.get(edge.from)!));
}

/** The line beside the root: "4 waves · 1 redundant", or "No dependencies yet". */
export function summary(board: Board): string {
  if (board.edges.length === 0) return 'No dependencies yet';
  const waves = wavesOf(board).filter((wave) => !wave.loose).length;
  const redundant = board.edges.filter((edge) => edge.hidden).length - loopEdges(board).size;
  return `${waves} ${waves === 1 ? 'wave' : 'waves'}${redundant ? ` · ${redundant} redundant` : ''}`;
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
const MIN_ZOOM = 0.05;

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

/** The first look at a board: all of it while it stays readable (zoom 0.6 or more), else its top left corner at 0.8. */
export function firstView(board: Board, pane: Pane): Viewport {
  const fit = fitView(board, pane);
  return fit.zoom >= 0.6 ? fit : { zoom: 0.8, x: EDGE + LANE_PAD * 0.8, y: EDGE };
}

/**
 * The view that brings a card into the pane at the same zoom: an axis on which the card is cut centres it, the other stays where it
 * is. `null` while the whole card shows.
 */
export function intoView(node: Pick<WaveNode, 'column' | 'row'>, { x, y, zoom }: Viewport, pane: Pane): Viewport | null {
  const at = cardPosition(node);
  const axis = (offset: number, start: number, length: number, room: number) =>
    start * zoom + offset >= 0 && (start + length) * zoom + offset <= room ? offset : room / 2 - (start + length / 2) * zoom;
  const next = { zoom, x: axis(x, at.x, CARD.width, pane.width), y: axis(y, at.y, CARD.height, pane.height) };
  return next.x === x && next.y === y ? null : next;
}

/** What a card says to a screen reader: the card, its wave, its direct links and what marks it. */
export function cardName(node: WaveNode, facts: { wave: string; waitsFor: number; blocks: number; critical: boolean; outside: boolean; matches: boolean }): string {
  const { id, title, status } = node.item;
  const marks = [facts.critical && 'critical path', facts.outside && 'blocked from outside', !facts.matches && 'does not match the filter'].filter(Boolean);
  return [`${id}: ${title} (${status})`, facts.wave.toLowerCase(), `waits for ${facts.waitsFor}`, `blocks ${facts.blocks}`, ...marks].join(', ');
}

/** What an arrow says: "A blocks B", and why it is drawn differently. */
export function edgeName(edge: WaveEdge, title: (id: string) => string, loop: boolean): string {
  return `${title(edge.from)} blocks ${title(edge.to)}${loop ? ', closes a loop' : edge.hidden ? ', redundant' : ''}${edge.lifted ? ', through items inside them' : ''}`;
}
