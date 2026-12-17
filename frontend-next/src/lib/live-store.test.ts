import { print } from 'graphql';
import { beforeEach, expect, test, vi } from 'vitest';
import { ChangeType, ItemChangedDocument, type ItemRowFragment } from '@/graphql/generated';
import { createLiveStore, type ChangeEvent } from '@/lib/live-store';

const row = (id: string, title = id): ItemRowFragment => ({
  id,
  slug: id,
  title,
  status: 'todo',
  type: 'task',
  priority: 'normal',
  tags: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  order: 'a0',
  etag: `e-${title}`,
  parentId: null,
  blockingIds: [],
  blockedByIds: []
});
const snapshotOf = (...ids: string[]): ChangeEvent => ({
  type: ChangeType.InitialSnapshot,
  itemId: '',
  items: ids.map((id) => row(id))
});
const created = (id: string, title?: string): ChangeEvent => ({ type: ChangeType.Created, itemId: id, item: row(id, title) });
const updated = (id: string, title: string): ChangeEvent => ({ type: ChangeType.Updated, itemId: id, item: row(id, title) });
const deleted = (id: string): ChangeEvent => ({ type: ChangeType.Deleted, itemId: id });

let frame: (() => void) | undefined;
let frames = 0;
function makeStore() {
  const store = createLiveStore((run) => {
    frames++;
    frame = run;
  });
  const publishes = vi.fn();
  store.subscribe(publishes);
  return { store, publishes };
}
const runFrame = () => {
  const run = frame!;
  frame = undefined;
  run();
};

beforeEach(() => {
  frame = undefined;
  frames = 0;
  vi.stubGlobal('performance', { mark: vi.fn() });
});

test('a snapshot replaces the map and publishes at once', () => {
  const { store, publishes } = makeStore();
  store.push(snapshotOf('a', 'b'));
  store.push(snapshotOf('c'));
  expect([...store.getSnapshot().rows.keys()]).toEqual(['c']);
  expect(publishes).toHaveBeenCalledTimes(2);
  expect(frame).toBeUndefined();
});

test('created and updated upsert, deleted removes', () => {
  const { store } = makeStore();
  store.push(snapshotOf('a'));
  store.push(created('b'));
  store.push(updated('a', 'renamed'));
  runFrame();
  expect(store.getSnapshot().rows.get('a')?.title).toBe('renamed');
  expect(store.getSnapshot().rows.has('b')).toBe(true);
  store.push(deleted('a'));
  runFrame();
  expect([...store.getSnapshot().rows.keys()]).toEqual(['b']);
});

test('events apply in arrival order: update then delete deletes, delete then create keeps', () => {
  const { store } = makeStore();
  store.push(snapshotOf('a', 'b'));
  store.push(updated('a', 'x'));
  store.push(deleted('a'));
  store.push(deleted('b'));
  store.push(created('b', 'again'));
  runFrame();
  expect([...store.getSnapshot().rows.keys()]).toEqual(['b']);
  expect(store.getSnapshot().rows.get('b')?.title).toBe('again');
});

test('a burst of 1,000 events costs one scheduled run and one publish', () => {
  const { store, publishes } = makeStore();
  store.push(snapshotOf());
  publishes.mockClear();
  for (let i = 0; i < 1000; i++) store.push(created(`i${i}`));
  expect(publishes).not.toHaveBeenCalled();
  expect(frames).toBe(1);
  runFrame();
  expect(publishes).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot().rows.size).toBe(1000);
});

test('a published map is never mutated afterwards', () => {
  const { store } = makeStore();
  store.push(snapshotOf('a'));
  const before = store.getSnapshot();
  store.push(created('b'));
  runFrame();
  expect(before.rows.size).toBe(1);
  expect(store.getSnapshot()).not.toBe(before);
});

test('a snapshot drops events queued before it', () => {
  const { store } = makeStore();
  store.push(created('old'));
  store.push(snapshotOf('a'));
  runFrame();
  expect([...store.getSnapshot().rows.keys()]).toEqual(['a']);
});

test('the subscription asks for row fields only and leaves archived items out', () => {
  const doc = print(ItemChangedDocument);
  expect(doc).toContain('itemChanged(includeInitial: true, includeArchived: false)');
  expect(doc).not.toMatch(/\b(body|extra)\b/);
});
