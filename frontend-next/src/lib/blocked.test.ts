import { describe, expect, it } from 'vitest';
import { createBlockedStore, startBlockedStore } from './blocked';
import { createLiveStore } from './live-store';
import { ChangeType } from '@/graphql/generated';

/** A fetch the test settles by hand. */
function gate() {
  const calls: ((ids: string[]) => void)[] = [];
  const fetchIds = () => new Promise<string[]>((resolve) => calls.push(resolve));
  return { calls, fetchIds };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('createBlockedStore', () => {
  it('publishes the IDs of the server, and only when the set changes', async () => {
    const store = createBlockedStore();
    let seen = 0;
    store.subscribe(() => seen++);
    await store.refresh(async () => ['a', 'b']);
    await store.refresh(async () => ['b', 'a']);
    expect([...store.getIds()].sort()).toEqual(['a', 'b']);
    expect(seen).toBe(1);
    await store.refresh(async () => ['a']);
    expect(store.getIds().has('b')).toBe(false);
    expect(seen).toBe(2);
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
    expect(fetches).toBe(1); // the first look
    live.push({ type: ChangeType.InitialSnapshot, itemId: '', items: [] });
    await tick();
    expect(fetches).toBe(2);
    for (let n = 0; n < 50; n++) live.push({ type: ChangeType.Created, itemId: `x${n}`, item: { id: `x${n}` } as never });
    frames.forEach((run) => run());
    await tick();
    expect(fetches).toBe(3); // 50 events, one frame, one refresh
    stop();
    live.push({ type: ChangeType.InitialSnapshot, itemId: '', items: [] });
    await tick();
    expect(fetches).toBe(3);
  });
});
