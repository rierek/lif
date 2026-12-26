// The pure part of the Board view: which cards stand in which column and lane, in what order, which of them are drawn, where the
// keys go, where a card may move and how it is named. It loads with the board (`routes/board-view.tsx`), never with the first page.
import { checkedOf } from '@/components/data-view-toolbar/data-view-toolbar-model';
import type { FacetChoice } from '@/components/data-view/data-view';
import { statusColumnsOf } from '@/lib/column-order';
import { CloseVerb } from '@/graphql/generated';
import { allowed } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import type { ProgressById } from '@/lib/progress';
import { orderRows, sortItems, type OrderConfig } from '@/lib/order';
import { type GlyphEntry, type Workflow } from '@/lib/workflow';

/** A card is 5rem high and the next one starts 0.5rem below it. The grid places cards by this, so it never measures one. */
export const PITCH = 5.5;
// The other fixed heights of the grid, in rem: the head of a lane, the room above the first card of a cell, the "N more" line
// under a cut cell of a lane and the gap between two lanes.
export const LANE_HEAD = 2.75;
export const CELL_PAD = 0.5;
export const FOOT = 2.75;
export const LANE_GAP = 0.5;
/** A finished column shows its newest cards only (D90); in a lane its cell shows fewer and opens. */
export const CAP = 20;
export const LANE_CAP = 3;
/** Cards drawn above and below the ones in view. */
const OVERSCAN = 2;
const BY_PRIORITY = ['priority', 'type', 'title'].map((id) => ({ id, desc: false }));
/** The key of the lane of the cards without a container. */
const NO_CONTAINER = 'none';

export interface BoardColumn {
  status: GlyphEntry;
  /** The found cards of the column in the shown lanes, the ones behind the cap too. */
  count: number;
}

/** One lane and one column: all cards in their order, and how many of them show before the cap cuts. */
export interface BoardCell {
  rows: readonly Row[];
  cap: number;
}

/** What the head of a lane says. */
export interface LaneHeading {
  label: string;
  /** The container of the lane, with its status and menu. */
  item?: Row;
  /** A priority lane or a type lane: its value. */
  priority?: string;
  type?: string;
  /** The found cards of the lane in the shown columns. */
  count: number;
  /**
   * The progress of the lane, whatever is filtered or hidden. A container lane takes the numbers of the core (as the Roadmap),
   * and has none before they arrive; every other lane counts its cards and the finished ones among them.
   */
  done?: number;
  total?: number;
}

export interface BoardLane {
  /** The ID of the container, the priority or type name, `none`; `''` on a board without groups. */
  key: string;
  /** None on a board without groups. */
  heading?: LaneHeading;
  /** One cell per column, in column order. */
  cells: readonly BoardCell[];
}

/** A lane a person can pick, with its found cards. */
export interface LaneOption {
  key: string;
  label: string;
  count: number;
}

export interface Board {
  /** The shown columns. */
  columns: readonly BoardColumn[];
  /** The shown lanes. */
  lanes: readonly BoardLane[];
  /** The found cards of the shown columns and lanes, what the toolbar counts. */
  rows: readonly Row[];
  /** All cards of the shown columns and lanes, without search and filters. */
  total: number;
  /** All cards, also those of hidden columns and lanes, without search and filters. */
  cards: number;
  /** The found cards that stand in a hidden column or lane. */
  hidden: number;
  /** The lanes "Lanes" offers; none on a board without groups. */
  laneOptions: readonly LaneOption[];
  /** The lanes a person picked that the project knows; empty: all lanes. */
  picked: readonly string[];
  /** The lanes that start open: those with a card in the first status that is not finished, else the first one. */
  expanded: ReadonlySet<string>;
}

export interface BoardSettings {
  /** "Show containers": items of a type with emphasis are cards too. */
  containers: boolean;
  /** The statuses whose columns a person hid. */
  hiddenColumns: readonly string[];
  /** The order of the columns a person saved; none: the default order. */
  statusOrder?: readonly string[];
  /** The Status filter: the columns of the statuses it takes out do not show. */
  statusFilter?: FacetChoice;
  /** "Group by" as the address says it: `priority`, `type`, a container type, or none of these. */
  group: string | null;
  /** The lanes a person picked. */
  lanes: readonly string[];
  /** A search or a filter is on: only lanes with cards show. */
  filtering: boolean;
}

/** The types that hold other items below the top type of the hierarchy: the board groups by them. */
const containerTypes = (workflow: Workflow) => {
  const top = Math.min(...workflow.types.flatMap((type) => type.rank ?? []));
  return workflow.types.filter((type) => type.rank !== null && type.rank > top && type.childTypes?.length && type.name !== 'priority' && type.name !== 'type');
};

/** "Group by" as the board takes it: a value the project does not know is no group. */
export const groupingOf = (group: string | null, workflow: Workflow): string | null =>
  group === 'priority' || group === 'type' || containerTypes(workflow).some((type) => type.name === group) ? group : null;

/** The values of "Group by", in the order of the View settings. */
export const groupChoices = (workflow: Workflow) => [
  { value: '', label: 'None' },
  ...[...containerTypes(workflow).map((type) => type.name), 'priority', 'type'].map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))
];

/** Whether an item is a card: the items the lanes are made of are not, containers only when they show. */
export const isCard = (row: Row, workflow: Workflow, { containers, group }: Pick<BoardSettings, 'containers' | 'group'>) =>
  (row.type !== group || group === 'type') && (containers || !workflow.type(row.type).emphasis);

/** The lane of a card under `group` (`groupingOf`): its priority, its type, or its nearest ancestor of the container type. */
export function laneKeyOf(row: Row, all: ReadonlyMap<string, Row>, group: string | null, workflow: Workflow): string {
  if (group === null) return '';
  if (group === 'priority') return row.priority || workflow.defaults.priority;
  if (group === 'type') return row.type;
  const seen = new Set<string>();
  // A parent cycle in the files must not hang the board.
  for (let id = row.parentId; id && !seen.has(id); ) {
    const parent = all.get(id);
    if (!parent) break;
    if (parent.type === group) return parent.id;
    seen.add(id);
    id = parent.parentId;
  }
  return NO_CONTAINER;
}

interface LaneStats {
  /** All cards, the finished ones, those in shown columns, and the found ones in shown columns. */
  total: number;
  done: number;
  shown: number;
  found: number;
}

/** All cards of each lane, whatever is filtered: the one place that counts a lane (a container lane shows the core's numbers instead, D131). */
function countLanes(all: ReadonlyMap<string, Row>, workflow: Workflow, card: (row: Row) => boolean, laneOf: (row: Row) => string, hidden: ReadonlySet<string>) {
  const stats = new Map<string, LaneStats>();
  let cards = 0;
  for (const row of all.values()) {
    if (!card(row)) continue;
    cards++;
    const key = laneOf(row);
    let lane = stats.get(key);
    if (!lane) stats.set(key, (lane = { total: 0, done: 0, shown: 0, found: 0 }));
    lane.total++;
    if (workflow.status(row.status).archive) lane.done++;
    if (!hidden.has(row.status)) lane.shown++;
  }
  return { stats, cards };
}

/** The keys of the lanes in their order, the empty ones a person has no use for left out. */
function laneOrder(all: ReadonlyMap<string, Row>, workflow: Workflow, group: string | null, stats: ReadonlyMap<string, LaneStats>, filtering: boolean): string[] {
  if (group === null) return [''];
  const has = (key: string) => (stats.get(key)?.[filtering ? 'found' : 'shown'] ?? 0) > 0;
  if (group === 'priority' || group === 'type') {
    const names = (group === 'priority' ? workflow.priorities : workflow.types).map((entry) => entry.name);
    const unknown = [...stats.keys()].filter((key) => !names.includes(key)).sort();
    return [...names, ...unknown].filter(has);
  }
  const rank = (row: Row) => workflow.status(row.status).order;
  const containers = [...all.values()]
    .filter((row) => row.type === group)
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1));
  const finished = (row: Row) => workflow.status(row.status).archive;
  // An open container without cards has a lane, so its menu can offer "New child"; a finished one does not.
  const open = containers.filter((row) => !finished(row) && (!filtering || has(row.id)));
  return [...open.map((row) => row.id), ...(has(NO_CONTAINER) ? [NO_CONTAINER] : []), ...containers.filter((row) => finished(row) && has(row.id)).map((row) => row.id)];
}

/**
 * The board of `found` (what search and filters leave of `all`): one column per configured status and per status that an item has and
 * the configuration lacks, in the order of `statusColumnsOf`, so no column comes or goes while a person types; with "Group by" one lane
 * per value, every card in exactly one. Hidden columns and lanes and the columns the Status filter takes out are left out; a value the
 * project does not know hides nothing. Open
 * columns order by priority, type and title, finished ones show the newest change first; all cards are sorted once and then split.
 */
export function buildBoard(all: ReadonlyMap<string, Row>, found: readonly Row[], workflow: Workflow, settings: BoardSettings, figures: ProgressById | null = null): Board {
  const config: OrderConfig = {
    statuses: workflow.statuses.map((e) => e.name),
    priorities: workflow.priorities.map((e) => e.name),
    types: workflow.types.map((e) => e.name),
    defaultPriority: workflow.defaults.priority
  };
  const group = groupingOf(settings.group, workflow);
  const hiddenColumns = new Set(settings.hiddenColumns);
  const ordered = statusColumnsOf(workflow, all.values(), settings.statusOrder ?? []).statuses;
  const passes = new Set(checkedOf(settings.statusFilter, ordered.map((status) => status.name)));
  const statuses = ordered.filter((status) => !hiddenColumns.has(status.name) && passes.has(status.name));
  const column = new Map(statuses.map((status, at) => [status.name, at]));
  const card = (row: Row) => isCard(row, workflow, { containers: settings.containers, group });
  const laneOf = (row: Row) => laneKeyOf(row, all, group, workflow);

  const { stats, cards } = countLanes(all, workflow, card, laneOf, hiddenColumns);
  const foundCards: { row: Row; lane: string }[] = [];
  for (const row of found) {
    if (!card(row)) continue;
    const lane = laneOf(row);
    foundCards.push({ row, lane });
    // A found card is one of `all`, so its lane is counted.
    if (!hiddenColumns.has(row.status)) stats.get(lane)!.found++;
  }

  const listed = laneOrder(all, workflow, group, stats, settings.filtering);
  // A picked lane the filters leave empty is still picked; a key no lane of the project has is ignored.
  // A lane is known when the project has that container, priority or type, whether or not it has a card in a shown column: a
  // saved pick never turns into all lanes.
  const known = (key: string) =>
    group === 'priority' || group === 'type'
      ? stats.has(key) || (group === 'priority' ? workflow.priorities : workflow.types).some((entry) => entry.name === key)
      : key === NO_CONTAINER || all.get(key)?.type === group;
  const picked = group === null ? [] : settings.lanes.filter(known);
  const isPicked = (key: string) => picked.length === 0 || picked.includes(key);
  const keys = listed.filter(isPicked);

  const open: Row[] = [];
  const finished: Row[] = [];
  const laneOfRow = new Map<Row, string>();
  for (const { row, lane } of foundCards) {
    // A status without a column: hidden, taken out by the filter, or changed since the server was asked.
    if (!column.has(row.status) || !isPicked(lane)) continue;
    laneOfRow.set(row, lane);
    (workflow.status(row.status).archive ? finished : open).push(row);
  }
  const rows = [...laneOfRow.keys()];
  const cellRows = new Map(keys.map((key) => [key, statuses.map((): Row[] => [])]));
  for (const row of orderRows(open, BY_PRIORITY, false, config)) cellRows.get(laneOfRow.get(row)!)![column.get(row.status)!]!.push(row);
  for (const row of sortItems(finished, 'updated', false, config)) cellRows.get(laneOfRow.get(row)!)![column.get(row.status)!]!.push(row);

  const label = (key: string) => (group === 'priority' || group === 'type' ? key : key === NO_CONTAINER ? `No ${group}` : (all.get(key)?.title ?? key));
  const cap = group === null ? CAP : LANE_CAP;
  const lanes = keys.map((key): BoardLane => {
    const cells = cellRows.get(key)!.map((list, at) => ({ rows: list, cap: statuses[at]!.archive ? cap : Infinity }));
    if (group === null) return { key, cells };
    const { total = 0, done = 0, found: count = 0 } = stats.get(key) ?? {};
    // A container lane is an item of the store: its numbers are the core's. "No epic" is none, like priority and type lanes.
    const byCore = group !== 'priority' && group !== 'type' && key !== NO_CONTAINER;
    const figure = byCore ? figures?.get(key) : undefined;
    const heading: LaneHeading = { label: label(key), count, done: byCore ? figure?.completed : done, total: byCore ? figure?.total : total };
    if (group === 'priority') heading.priority = key;
    else if (group === 'type') heading.type = key;
    else heading.item = all.get(key);
    return { key, heading, cells };
  });

  let total = 0;
  for (const [key, lane] of stats) if (isPicked(key)) total += lane.shown;
  const columns = statuses.map((status, at) => ({ status, count: lanes.reduce((sum, lane) => sum + lane.cells[at]!.rows.length, 0) }));

  const firstOpen = workflow.statuses.find((status) => !status.archive)?.name;
  const expanded = new Set(rows.filter((row) => row.status === firstOpen).map((row) => laneOfRow.get(row)!));
  if (expanded.size === 0 && keys.length > 0) expanded.add(keys[0]!);

  const laneOptions =
    group === null
      ? []
      : [...listed, ...picked.filter((key) => !listed.includes(key))].map((key) => ({ key, label: label(key), count: stats.get(key)?.found ?? 0 }));

  return { columns, lanes, rows, total, cards, hidden: foundCards.filter(({ row }) => !laneOfRow.has(row)).length, laneOptions, picked, expanded };
}

export const shownRows = ({ rows, cap }: BoardCell, more = false): readonly Row[] => (!more && rows.length > cap ? rows.slice(0, cap) : rows);

/**
 * Where the lanes of a grouped board stand, in rem from the top of the scrolled content: under `start`, each head, then for an open
 * lane its cells, as high as the longest one. `cards` is where the first card of a lane starts, `height` how high its cells are.
 */
export function laneLayout(lanes: readonly { open: boolean; cells: readonly { shown: number; foot: boolean }[] }[], start: number): { cards: number; height: number }[] {
  let top = start;
  return lanes.map(({ open, cells }) => {
    const height = open ? CELL_PAD + Math.max(0, ...cells.map((cell) => cell.shown * PITCH + (cell.foot ? FOOT : 0))) : 0;
    const cards = top + LANE_HEAD + CELL_PAD;
    top += LANE_HEAD + height + LANE_GAP;
    return { cards, height };
  });
}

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

/** What a move of a card to one cell would do: nothing, be refused with a reason, or write (`complete`, `scrap`: by their dialog). */
export type MoveTarget = { kind: 'same' } | { kind: 'refused' | 'write' | 'complete' | 'scrap'; text: string };

/** The lane the card stands in. */
export const laneOfCard = (lanes: readonly BoardLane[], id: string): BoardLane | undefined =>
  lanes.find((lane) => lane.cells.some((cell) => cell.rows.some((row) => row.id === id)));

/**
 * The rule of a move, for the drop, the dimmed columns, Shift with an arrow and the words about them: a move changes the status
 * only, so another lane refuses it.
 */
export function moveTarget(row: Row, from: BoardLane | undefined, to: BoardLane | undefined, status: GlyphEntry, workflow: Pick<Workflow, 'status'>): MoveTarget {
  if (from?.key !== to?.key) {
    const container = from?.heading?.item?.type ?? to?.heading?.item?.type;
    const [stays, way] = container
      ? [container, 'Move to parent…']
      : [from?.heading?.priority === undefined ? 'type' : 'priority', 'Edit'];
    return { kind: 'refused', text: `The ${stays} stays. To change it, use “${way}”.` };
  }
  if (row.status === status.name) return { kind: 'same' };
  if (!status.known) return { kind: 'refused', text: 'This status is not configured.' };
  if (!status.closedBy) return { kind: 'write', text: `Set status to ${status.name}` };
  const kind = status.closedBy === CloseVerb.Complete ? 'complete' : 'scrap';
  const rule = allowed(`item.${kind}`, { status: row.status, finished: workflow.status(row.status).archive, container: false });
  return rule === true ? { kind, text: kind === 'complete' ? 'Complete' : 'Scrap' } : { kind: 'refused', text: rule };
}

/** The next shown column of a configured status before or after that of `status`. */
export function nextColumn(columns: readonly BoardColumn[], status: string, step: 1 | -1): GlyphEntry | undefined {
  for (let at = columns.findIndex((column) => column.status.name === status) + step; at >= 0 && at < columns.length; at += step) {
    if (columns[at]!.status.known) return columns[at]!.status;
  }
  return undefined;
}

/** The accessible name of a card: what it shows, and its status, which the column says to the eye. */
export function cardName(row: Row, workflow: Workflow, { blocked, parent }: { blocked: boolean; parent?: string }): string {
  const priority = row.priority && row.priority !== workflow.defaults.priority ? `, ${row.priority} priority` : '';
  return `${row.title}, ${row.status}, ${row.type} ${row.id}${priority}${blocked ? ', blocked' : ''}${parent ? `, in “${parent}”` : ''}`;
}
