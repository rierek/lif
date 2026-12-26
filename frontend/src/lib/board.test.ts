import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow as data } from '@/testing/items';
import { buildBoard, cardName, CAP, CELL_PAD, drawnIndices, FOOT, keptTarget, LANE_CAP, LANE_GAP, LANE_HEAD, laneLayout, moveTarget, nextColumn, nextTarget, PITCH, shownRows, visibleRange, type Board, type BoardSettings, type NavLane } from './board';

const workflow = buildWorkflow(data);
const base = items.find((row) => row.id === 'demo-t010')!;
const row = (id: string, extra: Partial<Row> = {}): Row => ({ ...base, id, title: id, priority: 'normal', status: 'todo', type: 'task', updatedAt: '2026-11-01T00:00:00Z', ...extra });
const storeOf = (rows: readonly Row[]) => new Map(rows.map((r) => [r.id, r]));
const ids = (rows: readonly Row[]) => rows.map((r) => r.id);
const board = (rows: readonly Row[], found = rows, settings: Partial<BoardSettings> = {}) =>
  buildBoard(storeOf(rows), found, workflow, { containers: false, hiddenColumns: [], group: null, lanes: [], filtering: found.length < rows.length, ...settings });
const column = (b: Board, status: string) => b.lanes[0]!.cells[b.columns.findIndex((c) => c.status.name === status)]!;
/** Each lane with its label and the IDs of its cards, column by column. */
const laneCards = (b: Board) => b.lanes.map((lane) => [lane.heading?.label, lane.cells.flatMap((cell) => ids(cell.rows))]);

describe('buildBoard', () => {
  it('has one column per configured status in order, then one dim column per unknown status of any item, found or not', () => {
    const rows = [row('a'), row('z', { status: 'waiting' }), row('b', { status: 'blocked-by-law' })];
    const b = board(rows, [rows[0]!]);
    expect(b.columns.map((c) => [c.status.name, c.status.known, c.count])).toEqual([
      ['draft', true, 0],
      ['todo', true, 1],
      ['in-progress', true, 0],
      ['completed', true, 0],
      ['scrapped', true, 0],
      ['blocked-by-law', false, 0],
      ['waiting', false, 0]
    ]);
  });

  it('orders an open column by priority, type and title, and a finished one by the newest change', () => {
    const rows = [
      row('task-b', { title: 'b' }),
      row('task-a', { title: 'a' }),
      row('bug', { type: 'bug', title: 'z' }),
      row('urgent', { priority: 'high', title: 'z' }),
      row('done-old', { status: 'completed', priority: 'critical', updatedAt: '2026-11-02T00:00:00Z' }),
      row('done-new', { status: 'completed', priority: 'low', updatedAt: '2026-11-03T00:00:00Z' })
    ];
    const b = board(rows);
    expect(ids(column(b, 'todo').rows)).toEqual(['urgent', 'bug', 'task-a', 'task-b']);
    expect(ids(column(b, 'completed').rows)).toEqual(['done-new', 'done-old']);
  });

  it('shows the newest 20 cards of a finished column and counts all of them', () => {
    const rows = Array.from({ length: 25 }, (_, i) => row(`d${i}`, { status: 'completed', updatedAt: `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));
    const b = board(rows);
    const shown = shownRows(column(b, 'completed'));
    expect(shown).toHaveLength(CAP);
    expect([shown[0]!.id, shown.at(-1)!.id]).toEqual(['d24', 'd5']);
    expect(b.columns.find((c) => c.status.name === 'completed')!.count).toBe(25);
  });

  it('leaves hidden columns out, counts their found cards apart and ignores a status it does not know', () => {
    const rows = [row('a'), row('b', { status: 'draft' }), row('c', { status: 'draft' })];
    const b = board(rows, [rows[0]!, rows[1]!], { hiddenColumns: ['draft', 'no-such-status'] });
    expect(b.columns.map((c) => c.status.name)).toEqual(['todo', 'in-progress', 'completed', 'scrapped']);
    expect({ rows: ids(b.rows), total: b.total, cards: b.cards, hidden: b.hidden }).toEqual({ rows: ['a'], total: 1, cards: 3, hidden: 1 });
  });

  it('holds no card of a type with emphasis unless containers show, and counts cards only', () => {
    const rows = [row('task'), row('epic', { type: 'epic' }), row('milestone', { type: 'milestone' })];
    expect(ids(column(board(rows), 'todo').rows)).toEqual(['task']);
    expect(board(rows).total).toBe(1);
    expect(board(rows, rows, { containers: true }).total).toBe(3);
    expect(column(board(rows, rows, { containers: true }), 'todo').rows).toHaveLength(3);
  });
});

describe('lanes', () => {
  const epic = (id: string, status: string, title = id) => row(id, { type: 'epic', status, title });
  // An epic with a feature and a task below it, an epic without cards in each state, and a task without an epic.
  const rows = [
    epic('e-done', 'completed'),
    epic('e-todo', 'todo'),
    epic('e-go', 'in-progress'),
    epic('e-empty', 'todo', 'z empty'),
    epic('e-gone', 'scrapped'),
    row('f', { type: 'feature', parentId: 'e-go' }),
    row('t-deep', { parentId: 'f', status: 'in-progress' }),
    row('t-todo', { parentId: 'e-todo' }),
    row('t-done', { parentId: 'e-done', status: 'completed' }),
    row('t-loose', { priority: 'high' })
  ];

  it('are the containers of the type, each card in the nearest one above it: open by status and title, then "No epic", then finished', () => {
    const b = board(rows, rows, { group: 'epic' });
    expect(laneCards(b)).toEqual([
      ['e-go', ['f', 't-deep']],
      ['e-todo', ['t-todo']],
      ['z empty', []],
      ['No epic', ['t-loose']],
      ['e-done', ['t-done']]
    ]);
    expect(b.cards).toBe(5);
    expect(b.laneOptions.map((o) => o.count)).toEqual([2, 1, 0, 1, 1]);
  });

  it('show only those with cards while a search or filter is on; a container lane has the numbers of the core, none before they arrive', () => {
    const b = board(rows, [rows[6]!], { group: 'epic' });
    expect(laneCards(b)).toEqual([['e-go', ['t-deep']]]);
    expect(b.lanes[0]!.heading).toMatchObject({ count: 1, done: undefined, total: undefined });
    // The core counts every item below the lane, archived ones included: not the two cards the board knows.
    const figures = new Map([['e-go', { id: 'e-go', completed: 3, total: 7, percent: 42 }]]);
    const counted = buildBoard(storeOf(rows), [rows[6]!], workflow, { containers: false, hiddenColumns: [], group: 'epic', lanes: [], filtering: true }, figures);
    expect(counted.lanes[0]!.heading).toMatchObject({ done: 3, total: 7 });
  });

  it('by priority and type follow the configured values that have cards, unknown ones last', () => {
    const list = [row('a', { priority: 'low' }), row('b', { priority: 'high' }), row('c', { priority: 'someday' }), row('d', { priority: undefined })];
    expect(board(list, list, { group: 'priority' }).lanes.map((lane) => lane.key)).toEqual(['high', 'normal', 'low', 'someday']);
    expect(board(rows, rows, { group: 'type' }).lanes.map((lane) => lane.key)).toEqual(['feature', 'task']);
  });

  it('are none for a group the project does not know', () => {
    expect(board(rows, rows, { group: 'saga' }).lanes.map((lane) => [lane.key, lane.heading])).toEqual([['', undefined]]);
  });

  it('a person picked are the only ones shown; a key no lane has is ignored', () => {
    const b = board(rows, rows, { group: 'epic', lanes: ['e-go', 'no-such-lane'] });
    expect(laneCards(b)).toEqual([['e-go', ['f', 't-deep']]]);
    expect({ picked: b.picked, total: b.total, cards: b.cards, hidden: b.hidden }).toEqual({ picked: ['e-go'], total: 2, cards: 5, hidden: 3 });
    expect(board(rows, rows, { group: 'epic', lanes: ['no-such-lane'] }).lanes).toHaveLength(5);
    // Nor does a lane whose cards all stand in hidden columns, or a priority no card has now, turn into all lanes.
    const hidden = board(rows, rows, { group: 'epic', lanes: ['e-go'], hiddenColumns: ['in-progress', 'todo', 'draft', 'completed', 'scrapped'].filter((name) => rows.some((r) => r.status === name)) });
    expect([hidden.picked, hidden.lanes.map((lane) => lane.key)]).toEqual([['e-go'], ['e-go']]);
    const gone = board([row('n', { priority: 'normal' })], undefined, { group: 'priority', lanes: ['high'] });
    expect([gone.picked, gone.lanes.length]).toEqual([['high'], 0]);
    // A picked lane that the filters leave empty is still picked: nothing shows, not every lane.
    const none = board(rows, [rows[7]!], { group: 'epic', lanes: ['e-go'] });
    expect({ lanes: none.lanes.length, hidden: none.hidden }).toEqual({ lanes: 0, hidden: 1 });
  });

  it('start open with a card in the first open status, else only the first one', () => {
    expect([...board(rows, rows, { group: 'epic' }).expanded]).toEqual(['e-go']);
    const waiting = rows.filter((r) => r.id !== 't-deep');
    expect([...board(waiting, waiting, { group: 'epic' }).expanded]).toEqual(['e-go']);
    expect([...board([epic('x', 'todo'), epic('y', 'todo'), row('t', { parentId: 'y' })], undefined, { group: 'epic' }).expanded]).toEqual(['x']);
  });

  it('show 3 finished cards of a cell, and all of them when opened', () => {
    const done = Array.from({ length: 5 }, (_, i) => row(`d${i}`, { status: 'completed', parentId: 'e-go' }));
    const cell = column(board([epic('e-go', 'todo'), ...done], undefined, { group: 'epic' }), 'completed');
    expect([shownRows(cell).length, shownRows(cell, true).length]).toEqual([LANE_CAP, 5]);
  });

  it('stand under each other, each as high as its longest cell', () => {
    const layout = laneLayout(
      [
        { open: true, cells: [{ shown: 1, foot: false }, { shown: 3, foot: true }] },
        { open: false, cells: [{ shown: 9, foot: false }] },
        { open: true, cells: [{ shown: 0, foot: false }] }
      ],
      2
    );
    const first = CELL_PAD + 3 * PITCH + FOOT;
    expect(layout).toEqual([
      { cards: 2 + LANE_HEAD + CELL_PAD, height: first },
      { cards: 2 + LANE_HEAD + first + LANE_GAP + LANE_HEAD + CELL_PAD, height: 0 },
      { cards: 2 + LANE_HEAD + first + LANE_GAP + LANE_HEAD + LANE_GAP + LANE_HEAD + CELL_PAD, height: CELL_PAD }
    ]);
  });
});

// Two lanes with heads; the second one folded at first.
const lanes: NavLane[] = [
  { head: '#one', open: true, cells: [['a1', 'a2'], []] },
  { head: '#two', open: false, cells: [['b1'], ['b2']] },
  { head: '#three', open: true, cells: [[], ['c1']] }
];

describe('the keys on lanes', () => {
  it('go over the end of a lane to the lane head, and from a head into the column last used or the nearest with cards', () => {
    expect(nextTarget(lanes, 'a2', 'ArrowDown', 0)).toBe('#two');
    expect(nextTarget(lanes, 'a1', 'ArrowUp', 0)).toBe('#one');
    expect(nextTarget(lanes, '#two', 'ArrowDown', 0)).toBe('#three');
    expect(nextTarget(lanes, '#three', 'ArrowDown', 0)).toBe('c1');
    expect(nextTarget(lanes, '#three', 'ArrowUp', 0)).toBe('#two');
    expect(nextTarget(lanes, '#two', 'ArrowUp', 0)).toBe('a2');
    expect(nextTarget(lanes, '#one', 'End', 0)).toBe('#three');
    expect(nextTarget(lanes, '#three', 'Home', 0)).toBe('#one');
  });

  it('hand the current card of a folded lane to the head of that lane', () => {
    const folded = lanes.map((lane) => (lane.head === '#one' ? { ...lane, open: false } : lane));
    expect(keptTarget(lanes, folded, 'a1')).toBe('#one');
    // Another program moved the card into a folded lane: the head of the lane that holds it, not a neighbour.
    const moved = folded.map((lane) => (lane.head === '#one' ? { ...lane, cells: [['x', 'a2']] } : lane));
    expect(keptTarget([{ head: null, open: true, cells: [['x', 'y']] }, ...folded], [{ head: null, open: true, cells: [['y']] }, ...moved], 'x')).toBe('#one');
  });
});

describe('the drawn cards', () => {
  it('are those in view and two more on each side, and the pinned ones outside', () => {
    // The first card starts at 3rem; the view shows 3rem + 10 pitches to 3rem + 13 pitches.
    expect(visibleRange(3, 2000, 3 + 10 * PITCH, 3 * PITCH)).toEqual([8, 15]);
    expect(visibleRange(3, 5, 0, 100)).toEqual([0, 5]);
    // A cell below the view draws nothing, one far above it too.
    expect(visibleRange(500, 5, 0, 30)).toEqual([0, 0]);
    expect(visibleRange(3, 5, 900, 30)).toEqual([5, 5]);
    expect(drawnIndices([8, 11], [1, 9, 40, -1])).toEqual([1, 8, 9, 10, 40]);
  });
});

// Three columns: two cards, none, three cards.
const flat: NavLane[] = [{ head: null, open: true, cells: [['a1', 'a2'], [], ['c1', 'c2', 'c3']] }];

describe('the keys', () => {
  it('walk a column up and down and stop at its ends', () => {
    expect(nextTarget(flat, 'a1', 'ArrowDown', 0)).toBe('a2');
    expect(nextTarget(flat, 'a2', 'ArrowDown', 0)).toBeUndefined();
    expect(nextTarget(flat, 'a1', 'ArrowUp', 0)).toBeUndefined();
    expect(nextTarget(flat, 'c3', 'Home', 2)).toBe('c1');
    expect(nextTarget(flat, 'c1', 'End', 2)).toBe('c3');
  });

  it('go to the nearest column with cards, at the same place or its last card', () => {
    expect(nextTarget(flat, 'c3', 'ArrowLeft', 2)).toBe('a2');
    expect(nextTarget(flat, 'a2', 'ArrowRight', 0)).toBe('c2');
    expect(nextTarget(flat, 'a1', 'ArrowLeft', 0)).toBeUndefined();
  });
});

describe('the current card after a change', () => {
  const after = (cells: string[][]): NavLane[] => [{ head: null, open: true, cells }];

  it('stays on the same item in another column', () => {
    expect(keptTarget(flat, after([['a2'], ['a1'], []]), 'a1')).toBe('a1');
  });

  it('goes to the next card of the cell, else the one before, else the first card', () => {
    expect(keptTarget(flat, after([[], [], ['c1', 'c3']]), 'c2')).toBe('c3');
    expect(keptTarget(flat, after([[], [], ['c1']]), 'c3')).toBe('c1');
    expect(keptTarget(flat, after([['a1'], [], []]), 'c2')).toBe('a1');
  });
});

describe('the name of a card', () => {
  it('holds title, status, type and ID, then only what holds', () => {
    expect(cardName(row('demo-poster', { title: 'Print the poster' }), workflow, { blocked: false })).toBe('Print the poster, todo, task demo-poster');
    expect(cardName(row('demo-poster', { title: 'Print the poster', priority: 'high' }), workflow, { blocked: true, parent: 'Fair' })).toBe(
      'Print the poster, todo, task demo-poster, high priority, blocked, in “Fair”'
    );
  });
});

describe('moveTarget', () => {
  const epics = [row('one', { type: 'epic' }), row('two', { type: 'epic' })];
  const rows = [...epics, row('open', { parentId: 'one' }), row('done', { status: 'completed', parentId: 'two' }), row('odd', { status: 'waiting', parentId: 'one' })];
  const lanesOf = (group: string | null) => board(rows, rows, { group }).lanes;
  const to = (card: string, status: string, group: string | null = null, lane?: number) => {
    const lanes = lanesOf(group);
    const from = lanes.find((each) => each.cells.some((cell) => cell.rows.some((r) => r.id === card)))!;
    return moveTarget(rows.find((r) => r.id === card)!, from, lane === undefined ? from : lanes[lane]!, workflow.status(status), workflow);
  };

  it('writes an open status, asks the dialog for a closing one and does nothing on the own column', () => {
    expect(to('open', 'in-progress')).toEqual({ kind: 'write', text: 'Set status to in-progress' });
    expect(to('open', 'completed')).toEqual({ kind: 'complete', text: 'Complete' });
    expect(to('open', 'scrapped')).toEqual({ kind: 'scrap', text: 'Scrap' });
    expect(to('open', 'todo')).toEqual({ kind: 'same' });
  });

  it('refuses a status that is not configured and closing a finished card', () => {
    expect(to('open', 'waiting')).toEqual({ kind: 'refused', text: 'This status is not configured.' });
    expect(to('done', 'scrapped')).toEqual({ kind: 'refused', text: 'This item is already completed.' });
    expect(to('odd', 'todo')).toEqual({ kind: 'write', text: 'Set status to todo' });
  });

  it('refuses another lane with the way out that the grouping has', () => {
    const other = (group: string) => lanesOf(group).findIndex((lane) => !lane.cells.some((cell) => cell.rows.some((r) => r.id === 'open')));
    expect(to('open', 'draft', 'epic', other('epic'))).toEqual({ kind: 'refused', text: 'The epic stays. To change it, use “Move to parent…”.' });
    const byPriority = board([row('open'), row('high', { priority: 'high' })], undefined, { group: 'priority' }).lanes;
    expect(moveTarget(row('open'), byPriority[1]!, byPriority[0]!, workflow.status('draft'), workflow)).toEqual({ kind: 'refused', text: 'The priority stays. To change it, use “Edit”.' });
  });

  it('steps over a column whose status is not configured', () => {
    const { columns } = board(rows);
    expect(nextColumn(columns, 'todo', 1)?.name).toBe('in-progress');
    expect(nextColumn(columns, 'todo', -1)?.name).toBe('draft');
    expect(nextColumn(columns, 'scrapped', 1)).toBeUndefined();
    expect(nextColumn(columns, 'draft', -1)).toBeUndefined();
  });
});
