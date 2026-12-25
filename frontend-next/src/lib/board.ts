// The pure part of the Board view: which cards stand in which column, in what order, which of them are drawn, where the keys go and
// how a card is named. It loads with the board (`routes/board-view.tsx`), never with the first page.
import type { Row } from '@/lib/live-store';
import { orderRows, sortItems, type OrderConfig } from '@/lib/order';
import { groupByStatus, type GlyphEntry, type Workflow } from '@/lib/workflow';

/** A card is 5rem high and the next one starts 0.5rem below it. The grid places cards by this, so it never measures one. */
export const PITCH = 5.5;
/** A finished column shows its newest cards only (D90). */
export const CAP = 20;
/** Cards drawn above and below the ones in view. */
const OVERSCAN = 2;
const BY_PRIORITY = ['priority', 'type', 'title'].map((id) => ({ id, desc: false }));

export interface BoardColumn {
  status: GlyphEntry;
  /** The found cards of the column, the ones behind the cap too. */
  count: number;
}

/** One lane and one column: all cards in their order, and how many of them show before the cap cuts. */
export interface BoardCell {
  rows: readonly Row[];
  cap: number;
}

export interface BoardLane {
  /** `''` on a board without groups. */
  key: string;
  /** One cell per column, in column order. */
  cells: readonly BoardCell[];
}

export interface Board {
  /** The shown columns. */
  columns: readonly BoardColumn[];
  lanes: readonly BoardLane[];
  /** The found cards of the shown columns, what the toolbar counts. */
  rows: readonly Row[];
  /** All cards of the shown columns, without search and filters. */
  total: number;
  /** All cards, also those of hidden columns, without search and filters. */
  cards: number;
  /** The found cards that stand in a hidden column. */
  hidden: number;
}

export interface BoardSettings {
  /** "Show containers": items of a type with emphasis are cards too. */
  containers: boolean;
  /** The statuses whose columns a person hid. */
  hiddenColumns: readonly string[];
}

export const isCard = (row: Row, workflow: Workflow, { containers }: Pick<BoardSettings, 'containers'>) => containers || !workflow.type(row.type).emphasis;

/**
 * The board of `found` (what search and filters leave of `all`): one column per configured status in configured order, then one per
 * status that an item has and the configuration lacks, so no column comes or goes while a person types; the hidden ones left out. A
 * name the project does not know hides nothing. Open columns order by priority, type and title, finished ones show the newest
 * change first; all cards are sorted once and then split.
 */
export function buildBoard(all: ReadonlyMap<string, Row>, found: readonly Row[], workflow: Workflow, settings: BoardSettings): Board {
  const config: OrderConfig = {
    statuses: workflow.statuses.map((e) => e.name),
    priorities: workflow.priorities.map((e) => e.name),
    types: workflow.types.map((e) => e.name),
    defaultPriority: workflow.defaults.priority
  };
  const hidden = new Set(settings.hiddenColumns);
  const statuses = groupByStatus(workflow, all.values())
    .map((section) => section.status)
    .filter((status) => !hidden.has(status.name));
  const foundCards = found.filter((row) => isCard(row, workflow, settings));
  const rows = foundCards.filter((row) => !hidden.has(row.status));
  const open: Row[] = [];
  const finished: Row[] = [];
  for (const row of rows) (workflow.status(row.status).archive ? finished : open).push(row);
  const byStatus = new Map<string, Row[]>(statuses.map((status) => [status.name, []]));
  for (const row of orderRows(open, BY_PRIORITY, false, config)) byStatus.get(row.status)!.push(row);
  for (const row of sortItems(finished, 'updated', false, config)) byStatus.get(row.status)!.push(row);
  const cells = statuses.map((status) => ({ rows: byStatus.get(status.name)!, cap: status.archive ? CAP : Infinity }));
  let total = 0;
  let cards = 0;
  for (const row of all.values()) {
    if (!isCard(row, workflow, settings)) continue;
    cards++;
    if (!hidden.has(row.status)) total++;
  }
  const columns = statuses.map((status, at) => ({ status, count: cells[at]!.rows.length }));
  return { columns, lanes: [{ key: '', cells }], rows, total, cards, hidden: foundCards.length - rows.length };
}

export const shownRows = ({ rows, cap }: BoardCell): readonly Row[] => (rows.length > cap ? rows.slice(0, cap) : rows);

/**
 * The cards `[first, end)` of a cell that are drawn: those of the scroll box's view and two more on each side. `top` is where the
 * first card of the cell starts in the scrolled content; all lengths are in rem.
 */
export function visibleRange(top: number, count: number, scrollTop: number, viewHeight: number): [number, number] {
  const first = Math.min(count, Math.max(0, Math.floor((scrollTop - top) / PITCH) - OVERSCAN));
  const end = Math.min(count, Math.max(first, Math.ceil((scrollTop + viewHeight - top) / PITCH) + OVERSCAN));
  return [first, end];
}

/** The indices of `range`, plus the pinned cards outside it (the current and the open one hold the focus), in order. */
export function drawnIndices([first, end]: [number, number], pinned: readonly number[]): number[] {
  const out = Array.from({ length: end - first }, (_, i) => first + i);
  for (const at of pinned) if (at >= 0 && (at < first || at >= end) && !out.includes(at)) out.push(at);
  return out.sort((a, b) => a - b);
}

/** A lane as the keys see it: the IDs of the shown cards per column. `head` is the target of its head, `null` without lanes. */
export interface NavLane {
  head: string | null;
  open: boolean;
  cells: readonly (readonly string[])[];
}

/** Where a target (a card ID, or the head of a lane) stands; `card` is -1 for a head. */
function locate(lanes: readonly NavLane[], target: string): { lane: number; column: number; card: number } | undefined {
  for (let lane = 0; lane < lanes.length; lane++) {
    if (lanes[lane]!.head === target) return { lane, column: -1, card: -1 };
    const cells = lanes[lane]!.open ? lanes[lane]!.cells : [];
    for (let column = 0; column < cells.length; column++) {
      const card = cells[column]!.indexOf(target);
      if (card >= 0) return { lane, column, card };
    }
  }
  return undefined;
}

/** The first card of an open lane, else the first lane head: the tab stop of a board nobody has used. */
export function firstTarget(lanes: readonly NavLane[]): string | undefined {
  for (const lane of lanes) {
    if (!lane.open) continue;
    for (const cell of lane.cells) if (cell.length > 0) return cell[0];
  }
  return lanes.find((lane) => lane.head !== null)?.head ?? undefined;
}

/** The cards of the column nearest to `column` that has any in this lane. */
function nearestCell(cells: NavLane['cells'], column: number): readonly string[] | undefined {
  for (let away = 0; away < cells.length; away++) {
    const cell = cells[column - away]?.length ? cells[column - away] : cells[column + away];
    if (cell?.length) return cell;
  }
  return undefined;
}

/**
 * Where an arrow, Home or End takes the focus from `from`: up and down along the column and over the end of a lane to the next head,
 * left and right to the nearest column with cards in this lane. `column` is the one last used, for the way out of a head.
 */
export function nextTarget(lanes: readonly NavLane[], from: string, key: string, column: number): string | undefined {
  const at = locate(lanes, from);
  if (!at) return undefined;
  const heads = lanes.flatMap((lane) => lane.head ?? []);
  if (at.card < 0) {
    if (key === 'Home') return heads[0];
    if (key === 'End') return heads.at(-1);
    const down = key === 'ArrowDown';
    if (!down && key !== 'ArrowUp') return undefined;
    const lane = lanes[down ? at.lane : at.lane - 1];
    const cell = lane?.open ? nearestCell(lane.cells, column) : undefined;
    if (cell) return down ? cell[0] : cell.at(-1);
    return lanes[down ? at.lane + 1 : at.lane - 1]?.head ?? undefined;
  }
  const lane = lanes[at.lane]!;
  const cell = lane.cells[at.column]!;
  if (key === 'ArrowDown') return cell[at.card + 1] ?? lanes[at.lane + 1]?.head ?? undefined;
  if (key === 'ArrowUp') return cell[at.card - 1] ?? lane.head ?? undefined;
  if (key === 'Home' || key === 'End') {
    const all = lanes.flatMap((each) => (each.open ? each.cells[at.column]! : []));
    return key === 'Home' ? all[0] : all.at(-1);
  }
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  if (step === 0) return undefined;
  for (let next = at.column + step; next >= 0 && next < lane.cells.length; next += step) {
    const found = lane.cells[next]!;
    if (found.length > 0) return found[Math.min(at.card, found.length - 1)];
  }
  return undefined;
}

/**
 * The current target after the board changed: the same one wherever it went; when it is gone, the next card of its cell, else the
 * one before, else the head of its lane, else the first card.
 */
export function keptTarget(before: readonly NavLane[], after: readonly NavLane[], current: string): string | undefined {
  if (locate(after, current)) return current;
  const at = locate(before, current);
  if (at && at.card >= 0) {
    const cell = before[at.lane]!.cells[at.column]!;
    const shown = new Set(after.flatMap((lane) => (lane.open ? lane.cells.flat() : [])));
    const near = cell.slice(at.card + 1).find((id) => shown.has(id)) ?? cell.slice(0, at.card).reverse().find((id) => shown.has(id));
    if (near) return near;
    const head = before[at.lane]!.head;
    if (head !== null && after.some((lane) => lane.head === head)) return head;
  }
  return firstTarget(after);
}

/** The accessible name of a card: what it shows, and its status, which the column says to the eye. */
export function cardName(row: Row, workflow: Workflow, { blocked, parent }: { blocked: boolean; parent?: string }): string {
  const priority = row.priority && row.priority !== workflow.defaults.priority ? `, ${row.priority} priority` : '';
  return `${row.title}, ${row.status}, ${row.type} ${row.id}${priority}${blocked ? ', blocked' : ''}${parent ? `, in “${parent}”` : ''}`;
}
