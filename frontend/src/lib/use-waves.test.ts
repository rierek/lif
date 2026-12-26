import { describe, expect, it, vi } from 'vitest';
import { boardOf, fair, FAIR } from '@/testing/waves';
import { watchWaves, type WavesAnswer, type WavesRead } from './use-waves';

const root = fair[0]!;
const reply = (rows = fair): WavesRead => ({ data: { root, waves: boardOf(rows, FAIR) } });
const lost: WavesRead = { error: { networkError: new Error('gone') } };

/** A watch over a server whose answers the test gives one by one; `change` publishes new rows as a live event does. */
function setup() {
  let subscribe = () => {};
  let rows = new Map(fair.map((row) => [row.id, row]));
  const live = {
    getSnapshot: () => ({ rows }),
    subscribe: (listener: () => void) => {
      subscribe = listener;
      return () => (subscribe = () => {});
    }
  };
  const asked: ((answer: WavesRead) => void)[] = [];
  const read = vi.fn(() => new Promise<WavesRead>((resolve) => asked.push(resolve)));
  const published: WavesAnswer[] = [];
  const watch = watchWaves(read, live, (answer) => published.push(answer));
  return {
    watch,
    read,
    published,
    /** Answers the oldest open read and lets the watch take it. */
    answer: async (next: WavesRead) => {
      asked.shift()!(next);
      await Promise.resolve(); // the watch takes the answer before the test goes on
    },
    change: () => {
      rows = new Map(rows);
      subscribe();
    },
    /** A draft tells the listeners, the rows stay the same object. */
    draft: () => subscribe()
  };
}

describe('the watch of a waves board', () => {
  it('runs one read and holds one more for a burst of changes', async () => {
    const { read, answer, change } = setup();
    for (let i = 0; i < 20; i++) change();
    expect(read).toHaveBeenCalledTimes(1);
    await answer(reply());
    expect(read).toHaveBeenCalledTimes(2);
    await answer(reply());
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks nothing for a draft, which changes no item', async () => {
    const { read, answer, draft, change } = setup();
    await answer(reply());
    for (let i = 0; i < 20; i++) draft();
    expect(read).toHaveBeenCalledTimes(1);
    change();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps the last board when a later read gets no answer, and drops the problem with the next one', async () => {
    const { published, answer, change, watch } = setup();
    await answer(reply());
    change();
    await answer(lost);
    expect(published.at(-1)).toEqual({ data: published[0]!.data, problem: 'unreachable' });
    watch.refresh();
    await answer(reply());
    expect(published.at(-1)).toEqual({ data: published[0]!.data });
    expect(published.at(-1)!.data).toBe(published[0]!.data);
  });

  it('publishes nothing when a read finds the same board', async () => {
    const { published, answer, change } = setup();
    await answer(reply());
    change();
    await answer(reply());
    expect(published).toHaveLength(1);
  });

  it('drops an answer that comes after the watch has stopped', async () => {
    const { published, answer, change, read, watch } = setup();
    watch.stop();
    await answer(reply());
    change();
    expect(published).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('says that the item is unknown when the server answers without it', async () => {
    const { published, answer } = setup();
    await answer({ error: {} });
    expect(published).toEqual([{ problem: 'unknown' }]);
  });
});
