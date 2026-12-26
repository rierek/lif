import { useEffect, useRef, useState } from 'react';
import { useClient } from 'urql';
import { WavesDocument, type WavesQuery } from '@/graphql/waves/generated';
import { liveStore, type LiveStore, type Row } from '@/lib/live-store';
import type { Board } from '@/lib/waves';

export interface WavesData {
  root: Row;
  board: Board;
}

/** Why the last read gave nothing: the server does not know the item, or no answer came. */
export type WavesProblem = 'unknown' | 'unreachable';

export interface WavesAnswer {
  data?: WavesData;
  problem?: WavesProblem;
}

/** What one read of the board brings back. */
export interface WavesRead {
  data?: WavesQuery;
  error?: { networkError?: unknown };
}

/**
 * Reads one board with `read`, now and after each publish of `live` that changed a row. One read runs and one waits, so a burst
 * of changes costs two at most. A read without an answer keeps the last board and names the problem.
 */
export function watchWaves(read: () => PromiseLike<WavesRead>, live: Pick<LiveStore, 'subscribe' | 'getSnapshot'>, publish: (answer: WavesAnswer) => void) {
  let answer: WavesAnswer = {};
  let running = false;
  let again = false;
  let gone = false;
  // ponytail: the board is compared as text, so a publish that changes nothing on it re-renders nothing.
  let last = '';
  let rows = live.getSnapshot().rows;
  const say = (next: WavesAnswer) => publish((answer = next));
  let done = Promise.resolve();
  /** Resolves when a read that began after the call has been taken. */
  const load = () => {
    if (!running) return (done = drain());
    again = true;
    return done;
  };
  const drain = async () => {
    running = true;
    do {
      again = false;
      const { data, error } = await read();
      if (gone) return;
      if (data?.root) {
        const text = JSON.stringify(data);
        if (text !== last || !answer.data) say({ data: { root: data.root, board: data.waves } });
        else if (answer.problem) say({ data: answer.data });
        last = text;
      } else if (error?.networkError) say({ data: answer.data, problem: 'unreachable' });
      else {
        last = '';
        say({ problem: 'unknown' });
      }
    } while (again);
    running = false;
  };
  const stop = live.subscribe(() => {
    const next = live.getSnapshot().rows;
    if (next === rows) return; // a draft changed, not the items
    rows = next;
    void load();
  });
  void load();
  return {
    /** Reads again and answers with the board as it is then; none without an answer of the server. */
    refresh: async () => {
      await load();
      return answer.problem ? undefined : answer.data?.board;
    },
    stop: () => {
      gone = true;
      stop();
    }
  };
}

/** The Waves board of item `id`, read anew after each change of the items (network only); see `watchWaves`. */
export function useWaves(id: string | null) {
  const client = useClient();
  const [answer, setAnswer] = useState<WavesAnswer & { id: string }>();
  const read = useRef<() => Promise<Board | undefined>>(async () => undefined);
  useEffect(() => {
    if (!id) return;
    const watch = watchWaves(
      () => client.query(WavesDocument, { id }, { requestPolicy: 'network-only' }).toPromise(),
      liveStore,
      (next) => setAnswer({ id, ...next })
    );
    read.current = watch.refresh;
    return watch.stop;
  }, [id, client]);
  const current = answer && answer.id === id ? answer : undefined;
  return { data: current?.data, problem: current?.problem, refresh: () => read.current() };
}
