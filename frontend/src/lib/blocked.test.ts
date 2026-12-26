import { describe, expect, it } from 'vitest';
import { blockerTitles, blockingIds, createBlockedStore, startBlockedStore } from './blocked';
import { createLiveStore, type Row } from './live-store';
import { ChangeType } from '@/graphql/generated';

/** A fetch the test settles by hand. */
function gate() {
  const calls: ((ids: string[]) => void)[] = [];
  const fetchIds = () => new Promise<string[]>((resolve) => calls.push(resolve));
  return { calls, fetchIds };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('createBlockedStore', () => {
  it('publishes the IDs of the server once per run, and keeps the same set while the answer does not change', async () => {
    const store = createBlockedStore();
    let seen = 0;
    store.subscribe(() => seen++);
    await store.refresh(async () => ['a', 'b']);
    const first = store.getIds();
    await store.refresh(async () => ['b', 'a']);
    expect(store.getIds()).toBe(first);
    expect([...store.getIds()].sort()).toEqual(['a', 'b']);
    expect(seen).toBe(2);
    await store.refresh(async () => ['a']);
    expect(store.getIds().has('b')).toBe(false);
    expect(seen).toBe(3);
  });

  it('is not settled while a fetch runs or waits, and tells when it is', async () => {
    const store = createBlockedStore();
    const { calls, fetchIds } = gate();
    let seen = 0;
    store.subscribe(() => seen++);
    const done = store.refresh(fetchIds);
    void store.refresh(fetchIds);
    calls[0](['a']);
    await tick();
    expect([store.isSettled(), seen]).toEqual([false, 0]); // the second fetch is out; no half-way set is announced
    calls[1](['b']);
    await done;
    expect([store.isSettled(), seen]).toEqual([true, 1]);
  });

  it('collapses calls during a fetch into one more fetch', async () => {
    const store = createBlockedStore();
    const { calls, fetchIds } = gate();
    const done = store.refresh(fetchIds);
    void store.refresh(fetchIds);
    void store.refresh(fetchIds);
    void store.refresh(fetchIds);
    expect(calls).toHaveLength(1);
    calls[0](['a']);
    await tick();
    expect(calls).toHaveLength(2); // one more, not three
    calls[1](['b']);
    await done;
    expect([...store.getIds()]).toEqual(['b']);
  });

  it('settles with the first answer, also an empty one, and once when the first fetch fails', async () => {
    const answered = createBlockedStore();
    let seen = 0;
    answered.subscribe(() => seen++);
    expect(answered.isSettled()).toBe(false);
    await answered.refresh(async () => []);
    expect([answered.isSettled(), seen]).toEqual([true, 1]);
    const failed = createBlockedStore();
    await failed.refresh(async () => {
      throw new Error('down');
    });
    expect(failed.isSettled()).toBe(true);
  });

  it('keeps the last set when a fetch fails and asks again next time', async () => {
    const store = createBlockedStore();
    await store.refresh(async () => ['a']);
    await store.refresh(async () => {
      throw new Error('down');
    });
    expect([...store.getIds()]).toEqual(['a']);
    await store.refresh(async () => []);
    expect(store.getIds().size).toBe(0);
  });

  it('runs the refresh queued during a failing fetch', async () => {
    const store = createBlockedStore();
    let calls = 0;
    let fail!: () => void;
    const fetchIds = () => {
      if (++calls > 1) return Promise.resolve(['b']);
      return new Promise<string[]>((_, reject) => {
        fail = () => reject(new Error('down'));
      });
    };
    const first = store.refresh(fetchIds);
    void store.refresh(fetchIds); // arrives while the first one runs
    fail();
    await first;
    expect(calls).toBe(2);
    expect([...store.getIds()]).toEqual(['b']);
  });
});

describe('startBlockedStore', () => {
  it('refreshes once per publish of the live store: a batch of events is one refresh', async () => {
    const frames: (() => void)[] = [];
    const live = createLiveStore((run) => frames.push(run));
    const store = createBlockedStore();
    let fetches = 0;
    const client = {
      query: async () => {
        fetches++;
        return { data: { items: [] } };
      }
    };
    const stop = startBlockedStore(client as never, live, store);
    await tick();
    expect(fetches).toBe(0); // nothing to ask before the first snapshot
    live.push({ type: ChangeType.InitialSnapshot, itemId: '', items: [] });
    await tick();
    expect(fetches).toBe(1);
    for (let n = 0; n < 50; n++) live.push({ type: ChangeType.Created, itemId: `x${n}`, item: { id: `x${n}` } as never });
    frames.forEach((run) => run());
    await tick();
    expect(fetches).toBe(2); // 50 events, one frame, one refresh
    stop();
    live.push({ type: ChangeType.InitialSnapshot, itemId: '', items: [] });
    await tick();
    expect(fetches).toBe(2);
  });
});

describe('blockingIds', () => {
  const row = (id: string, status: string, patch: { blockingIds?: string[]; blockedByIds?: string[] } = {}) => ({ id, status, blockingIds: [], blockedByIds: [], ...patch }) as unknown as Row;
  const archive = (status: string) => status === 'completed';

  it('names an open item that another lists as a blocker, or that lists a target itself', () => {
    const rows = [row('a', 'todo'), row('b', 'todo', { blockedByIds: ['a'] }), row('c', 'in-progress', { blockingIds: ['b'] }), row('d', 'todo')];
    expect([...blockingIds(rows, archive)].sort()).toEqual(['a', 'c']);
  });

  it('leaves out a done blocker and an id that no row has', () => {
    const rows = [row('a', 'completed'), row('b', 'todo', { blockedByIds: ['a', 'ghost'] })];
    expect(blockingIds(rows, archive).size).toBe(0);
  });
});

describe('what a blocked item waits for', () => {
  const rows = new Map(
    [
      { id: 'parent', title: 'Parent', status: 'todo', parentId: null, blockedByIds: ['open', 'done'], blockingIds: [] },
      { id: 'child', title: 'Child', status: 'todo', parentId: 'parent', blockedByIds: [], blockingIds: [] },
      { id: 'open', title: 'Open', status: 'todo', parentId: null, blockedByIds: [], blockingIds: [] },
      { id: 'done', title: 'Done', status: 'completed', parentId: null, blockedByIds: [], blockingIds: [] },
      { id: 'other', title: 'Other', status: 'draft', parentId: null, blockedByIds: [], blockingIds: ['parent'] }
    ].map((row) => [row.id, row as unknown as Row])
  );
  const isArchive = (status: string) => status === 'completed';

  it('are the unfinished items of both link directions, else those of the parent that waits', () => {
    expect(blockerTitles(rows, 'parent', isArchive)).toEqual(['Open', 'Other']);
    expect(blockerTitles(rows, 'child', isArchive)).toEqual(['Open', 'Other']);
    expect(blockerTitles(rows, 'open', isArchive)).toEqual([]);
  });
});
