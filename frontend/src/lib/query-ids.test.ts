import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ItemFilter } from '@/graphql/generated';
import type { Row } from '@/lib/live-store';
import { createIdSetStore, narrow, type IdsSink } from '@/lib/query-ids';

interface Open {
  filter: ItemFilter;
  sink: IdsSink;
  stopped: boolean;
}

let opened: Open[];
function makeStore() {
  const store = createIdSetStore((filter, sink) => {
    const one: Open = { filter, sink, stopped: false };
    opened.push(one);
    return () => (one.stopped = true);
  });
  const changes = vi.fn();
  store.subscribe(changes);
  return { store, changes };
}
const ids = (...list: string[]) => ({ data: { itemIdsChanged: list } });
const last = () => opened[opened.length - 1];

beforeEach(() => {
  opened = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

test('no filter opens nothing and shows everything', () => {
  const { store } = makeStore();
  store.setFilter(undefined);
  expect(opened).toHaveLength(0);
  expect(store.getState()).toEqual({ ids: undefined, error: undefined, pending: false });
});

test('the search text goes out 200 ms after the last change, once', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'l' }, 200);
  vi.advanceTimersByTime(199);
  store.setFilter({ search: 'lo' }, 200);
  vi.advanceTimersByTime(199);
  expect(opened).toHaveLength(0);
  vi.advanceTimersByTime(1);
  expect(opened.map((o) => o.filter)).toEqual([{ search: 'lo' }]);
  expect(store.getState().pending).toBe(true);
});

test('clearing the text inside the debounce window sends nothing and shows all', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' }, 200);
  vi.advanceTimersByTime(100);
  store.setFilter(undefined, 200);
  vi.advanceTimersByTime(500);
  expect(opened).toHaveLength(0);
  expect(store.getState().ids).toBeUndefined();
});

test('an empty text after a result drops it at once and stops the subscription', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x'));
  store.setFilter(undefined, 200);
  expect(last().stopped).toBe(true);
  expect(store.getState()).toEqual({ ids: undefined, error: undefined, pending: false });
});

test('the same filter again keeps the subscription, and cancels a pending different one', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  store.setFilter({ search: 'ab' }, 200);
  store.setFilter({ search: 'a' }, 200);
  vi.advanceTimersByTime(1000);
  expect(opened).toHaveLength(1);
  expect(opened[0].stopped).toBe(false);
});

test('the IDs come in the server order and a live set replaces them without a new call', () => {
  const { store, changes } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('c', 'a', 'b'));
  expect(store.getState()).toEqual({ ids: ['c', 'a', 'b'], error: undefined, pending: false });
  last().sink.next(ids('a'));
  expect(store.getState().ids).toEqual(['a']);
  expect(opened).toHaveLength(1);
  expect(changes).toHaveBeenCalledTimes(3); // pending, first set, second set
});

test('an equal set does not notify and keeps the same array', () => {
  const { store, changes } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('a', 'b'));
  const before = store.getState().ids;
  changes.mockClear();
  last().sink.next(ids('a', 'b'));
  expect(store.getState().ids).toBe(before);
  expect(changes).not.toHaveBeenCalled();
});

test('a new filter keeps the old IDs until its answer comes and closes the old subscription', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x', 'y'));
  store.setFilter({ search: 'ab' });
  expect(opened[0].stopped).toBe(true);
  expect(store.getState()).toEqual({ ids: ['x', 'y'], error: undefined, pending: true });
  last().sink.next(ids('y'));
  expect(store.getState()).toEqual({ ids: ['y'], error: undefined, pending: false });
});

test('a late message of a closed subscription is ignored', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  const old = last();
  store.setFilter({ search: 'ab' });
  old.sink.next(ids('stale'));
  expect(store.getState().ids).toBeUndefined();
});

test('a server error (error frame) is shown, the last result stays, and nothing is retried', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x'));
  store.setFilter({ search: 'a AND (' });
  last().sink.error([{ message: 'parse error: unexpected end' }]);
  expect(store.getState()).toEqual({ ids: ['x'], error: 'parse error: unexpected end', pending: false });
  vi.advanceTimersByTime(60_000);
  expect(opened).toHaveLength(2);
});

test('a server error as a result with errors counts the same', () => {
  const { store } = makeStore();
  store.setFilter({ search: '(' });
  last().sink.next({ errors: [{ message: 'bad query' }] });
  expect(store.getState()).toEqual({ ids: undefined, error: 'bad query', pending: false });
  expect(last().stopped).toBe(true);
});

test('the next filter clears the error', () => {
  const { store } = makeStore();
  store.setFilter({ search: '(' });
  last().sink.error([{ message: 'bad' }]);
  store.setFilter({ search: 'ok' });
  expect(store.getState().error).toBeUndefined();
  last().sink.next(ids('a'));
  expect(store.getState()).toEqual({ ids: ['a'], error: undefined, pending: false });
});

test('a transport end is retried with back-off, and a message resets it', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.error(new Error('socket closed'));
  expect(opened[0].stopped).toBe(true);
  vi.advanceTimersByTime(249);
  expect(opened).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(opened).toHaveLength(2);
  last().sink.complete();
  vi.advanceTimersByTime(499);
  expect(opened).toHaveLength(2);
  vi.advanceTimersByTime(1);
  expect(opened).toHaveLength(3);
  last().sink.next(ids('a'));
  last().sink.complete();
  vi.advanceTimersByTime(250);
  expect(opened).toHaveLength(4);
  expect(store.getState().ids).toEqual(['a']);
});

test('stop closes the subscription and cancels a pending retry or debounce', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.error(new Error('x'));
  store.setFilter({ search: 'b' }, 200);
  store.stop();
  vi.advanceTimersByTime(60_000);
  expect(opened).toHaveLength(1);
});

test('stop forgets the result, so a view that opens again starts clean', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x'));
  store.stop();
  expect(store.getState()).toEqual({ ids: undefined, error: undefined, pending: false });
  store.setFilter({ search: 'a' });
  expect(opened).toHaveLength(2);
});

test('a sink that fires while subscribing does not leak the subscription', () => {
  let stopped = false;
  const store = createIdSetStore((_, sink) => {
    sink.next({ errors: [{ message: 'bad' }] });
    return () => (stopped = true);
  });
  store.setFilter({ search: '(' });
  expect(stopped).toBe(true);
  expect(store.getState().error).toBe('bad');
});

test('a filter is pending from the call on, also while it waits for the debounce, and no longer when the text is typed back', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x'));
  store.setFilter({ search: 'ab' }, 200);
  expect(store.getState()).toEqual({ ids: ['x'], error: undefined, pending: true });
  store.setFilter({ search: 'a' }, 200);
  expect(store.getState().pending).toBe(false);
});

test('a text typed back leaves no debounce behind: a live update afterwards pends nothing', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'a' });
  last().sink.next(ids('x'));
  store.setFilter({ search: 'ab' }, 200);
  store.setFilter({ search: 'a' }, 200);
  last().sink.next(ids('x', 'y'));
  expect(store.getState()).toEqual({ ids: ['x', 'y'], error: undefined, pending: false });
});

test('an answer or a refusal of the text before leaves the one that waits for the debounce pending', () => {
  const { store } = makeStore();
  store.setFilter({ search: 'peir' });
  store.setFilter({ search: 'pier' }, 200);
  last().sink.next(ids());
  expect(store.getState()).toEqual({ ids: [], error: undefined, pending: true });
  vi.advanceTimersByTime(200);
  store.setFilter({ search: 'piers' }, 200);
  last().sink.error([{ message: 'bad' }]);
  expect(store.getState().pending).toBe(true);
  vi.advanceTimersByTime(200);
  last().sink.next(ids('a'));
  expect(store.getState()).toEqual({ ids: ['a'], error: undefined, pending: false });
});

const row = (id: string): Row => ({ id }) as Row;
test('narrow keeps the order of the IDs and skips what the store does not hold', () => {
  const rows = new Map([row('a'), row('b'), row('c')].map((r) => [r.id, r] as const));
  expect(narrow(rows, ['c', 'x', 'a']).map((r) => r.id)).toEqual(['c', 'a']);
  expect(narrow(rows, [])).toEqual([]);
});

test('narrow to a set of 6,000 of 6,000 rows is cheap', () => {
  const all = Array.from({ length: 6_000 }, (_, i) => `id-${i}`);
  const rows = new Map(all.map((id) => [id, row(id)] as const));
  const shuffled = [...all].reverse();
  const t = performance.now();
  const out = narrow(rows, shuffled);
  expect(performance.now() - t).toBeLessThan(25);
  expect(out[0].id).toBe('id-5999');
});
