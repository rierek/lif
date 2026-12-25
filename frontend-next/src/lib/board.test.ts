import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow as data } from '@/testing/items';
import { buildBoard, cardName, CAP, drawnIndices, keptTarget, nextTarget, PITCH, shownRows, visibleRange, type Board, type NavLane } from './board';

const workflow = buildWorkflow(data);
const base = items.find((row) => row.id === 'demo-t010')!;
const row = (id: string, extra: Partial<Row> = {}): Row => ({ ...base, id, title: id, priority: 'normal', status: 'todo', type: 'task', updatedAt: '2026-11-01T00:00:00Z', ...extra });
const storeOf = (rows: readonly Row[]) => new Map(rows.map((r) => [r.id, r]));
const ids = (rows: readonly Row[]) => rows.map((r) => r.id);
const board = (rows: readonly Row[], found = rows, containers = false, hiddenColumns: string[] = []) => buildBoard(storeOf(rows), found, workflow, { containers, hiddenColumns });
const column = (b: Board, status: string) => b.lanes[0]!.cells[b.columns.findIndex((c) => c.status.name === status)]!;

describe('buildBoard', () => {
  it('has one column per configured status in order, then one dim column per unknown status of any item, found or not', () => {
    const rows = [row('a'), row('z', { status: 'waiting' }), row('b', { status: 'blocked-by-law' })];
    const b = board(rows, [rows[0]!]);
    expect(b.columns.map((c) => [c.status.name, c.status.known, c.count])).toEqual([
      ['in-progress', true, 0],
      ['todo', true, 1],
      ['draft', true, 0],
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
    const b = board(rows, [rows[0]!, rows[1]!], false, ['draft', 'no-such-status']);
    expect(b.columns.map((c) => c.status.name)).toEqual(['in-progress', 'todo', 'completed', 'scrapped']);
    expect({ rows: ids(b.rows), total: b.total, cards: b.cards, hidden: b.hidden }).toEqual({ rows: ['a'], total: 1, cards: 3, hidden: 1 });
  });

  it('holds no card of a type with emphasis unless containers show, and counts cards only', () => {
    const rows = [row('task'), row('epic', { type: 'epic' }), row('milestone', { type: 'milestone' })];
    expect(ids(column(board(rows), 'todo').rows)).toEqual(['task']);
    expect(board(rows).total).toBe(1);
    expect(board(rows, rows, true).total).toBe(3);
    expect(column(board(rows, rows, true), 'todo').rows).toHaveLength(3);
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
