import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBoard } from '@/lib/board';
import type { Row } from '@/lib/live-store';
import { NoAnswerError } from '@/lib/mutate';
import { createCardMove, shownOver, type Drop } from '@/lib/use-card-move';
import { buildWorkflow } from '@/lib/workflow';
import { items, workflow as data } from '@/testing/items';

// What no run in a browser covers: the cases that need a moment between two events.

const { store, save, addNotice } = vi.hoisted(() => ({ store: new Map<string, unknown>(), save: vi.fn(async () => {}), addNotice: vi.fn() }));

vi.mock('@/lib/live-store', () => ({ liveStore: { getSnapshot: () => ({ rows: store }), subscribe: () => () => {} } }));
vi.mock('@/lib/use-item-write', () => ({
  itemWriter: { version: () => undefined, view: () => ({ state: 'idle' }), unsaved: () => false, pending: () => ({}), edit: () => {}, save, dismiss: () => {} }
}));
vi.mock('@/lib/notices', () => ({ addNotice }));

const workflow = buildWorkflow(data);
const base = items.find((row) => row.id === 'demo-t010')!;
const alpha: Row = { ...base, id: 'a', title: 'Alpha', status: 'todo', type: 'task', parentId: null, etag: 'e1' };
const lanesOf = (rows: readonly Row[], group: string | null = null) =>
  buildBoard(new Map(rows.map((row) => [row.id, row])), rows, workflow, { containers: false, group, lanes: [], hiddenColumns: [], filtering: true }).lanes;
const drop: Drop = { card: alpha, patch: { status: 'draft' }, place: { lane: null }, seen: 'e1', opener: null };

let lanes = lanesOf([alpha]);
let left = false;
const host = { say: vi.fn(), banner: vi.fn(), moving: vi.fn(), focus: vi.fn() };
const { move } = createCardMove({
  ...host,
  lanes: () => lanes,
  workflow: () => workflow,
  connection: () => 'live',
  ask: async () => false,
  undoing: () => {},
  left: () => left
});

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  store.set('a', alpha);
  lanes = lanesOf([alpha]);
  left = false;
});

describe('card move', () => {
  it('drops the overlay of a card on its first other version', () => {
    const shown = shownOver(new Map([['a', { status: 'draft', etag: 'e1', at: '2026-12-26T00:00:00Z' }]]))!;
    expect(shown(alpha).status).toBe('draft');
    expect(shown({ ...alpha, status: 'completed', etag: 'e2' }).status).toBe('completed');
    expect(shownOver(new Map())).toBeUndefined();
  });

  it('refuses a second move while the first is still writing, also the one back', async () => {
    let answer = () => {};
    save.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)));
    const first = move(drop);
    // The person sees the card in "draft" and puts it back.
    const back = await move({ ...drop, card: { ...alpha, status: 'draft' }, patch: { status: 'todo' } });
    expect(back).toEqual({ kind: 'refused', reason: 'Nothing was changed. A change of this item is still on its way.' });
    expect(host.banner).toHaveBeenLastCalledWith({ id: 'a', message: '“Alpha”: Nothing was changed. A change of this item is still on its way.', again: undefined });
    expect(save).toHaveBeenCalledTimes(1);
    answer();
    await first;
  });

  it('writes nothing into a lane that a filter or a change took away during the drag', async () => {
    const epic: Row = { ...base, id: 'e', title: 'Epic', type: 'epic', parentId: null };
    lanes = lanesOf([epic, { ...alpha, parentId: 'e' }], 'epic');
    expect(await move({ ...drop, place: { lane: 'gone' } })).toEqual({ kind: 'refused', reason: 'Nothing was changed. The board changed during the move.' });
    // The same change of the own lane needs no lane at all: a card the search no longer finds still moves.
    lanes = [];
    expect(await move(drop)).toEqual({ kind: 'done' });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('claims no refusal when the server does not answer', async () => {
    save.mockRejectedValueOnce(new NoAnswerError());
    await move(drop);
    expect(host.banner).toHaveBeenLastCalledWith({ id: 'a', message: '“Alpha”: No answer from the server. The change may have been saved.', again: undefined });
    expect(host.moving).toHaveBeenLastCalledWith('a', null);
  });

  it('tells on the next page what ended after the person left the board', async () => {
    let answer = () => {};
    save.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)));
    const sent = move(drop);
    left = true;
    answer();
    await sent;
    expect(addNotice).toHaveBeenCalledWith('Set status of “Alpha” to draft.');
    expect(host.say).not.toHaveBeenCalled();
  });
});
