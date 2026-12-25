import { useEffect, useRef, useState } from 'react';
import { useClient } from 'urql';
import { WavesDocument } from '@/graphql/waves/generated';
import { liveStore, type Row } from '@/lib/live-store';
import type { Board } from '@/lib/waves';

export interface WavesData {
  root: Row;
  board: Board;
}

/** Why the last read gave nothing: the server does not know the item, or no answer came. */
export type WavesProblem = 'unknown' | 'unreachable';

interface Answer {
  id: string;
  data?: WavesData;
  problem?: WavesProblem;
}

/**
 * The Waves board of item `id`, read anew after each publish of the live store (network only). One request runs and one waits, so a
 * burst of changes costs two at most. A read without an answer keeps the last board and names the problem.
 */
export function useWaves(id: string | null) {
  const client = useClient();
  const [answer, setAnswer] = useState<Answer>();
  const retry = useRef(() => {});
  useEffect(() => {
    if (!id) return;
    let running = false;
    let again = false;
    let gone = false;
    // ponytail: the board is compared as text, so a publish that changes nothing on it re-renders nothing.
    let last = '';
    const load = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      do {
        again = false;
        const { data, error } = await client.query(WavesDocument, { id }, { requestPolicy: 'network-only' }).toPromise();
        if (gone) return;
        if (data?.root) {
          const text = JSON.stringify(data);
          const fresh = text !== last;
          last = text;
          setAnswer((now) => (fresh || !now?.data || now.id !== id ? { id, data: { root: data.root!, board: data.waves } } : now.problem ? { id, data: now.data } : now));
        } else if (error?.networkError) setAnswer((now) => ({ id, data: now?.id === id ? now.data : undefined, problem: 'unreachable' }));
        else {
          last = '';
          setAnswer({ id, problem: 'unknown' });
        }
      } while (again);
      running = false;
    };
    retry.current = () => void load();
    void load();
    const stop = liveStore.subscribe(() => void load());
    return () => {
      gone = true;
      stop();
    };
  }, [id, client]);
  const current = answer && answer.id === id ? answer : undefined;
  return { data: current?.data, problem: current?.problem, retry: () => retry.current() };
}
