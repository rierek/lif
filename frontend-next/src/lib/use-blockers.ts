import { useEffect, useRef, useState } from 'react';
import { BlockedCausesDocument } from '@/graphql/views/generated';
import { blockedStore } from '@/lib/blocked';
import type { BlockedItem } from '@/lib/blocked-causes';
import { client, connection } from '@/lib/client';

interface Blockers {
  /** The server's last answer; `undefined` before the first. */
  items: readonly BlockedItem[] | undefined;
  /** Why the last question was refused; the last answer stays. */
  error: string | undefined;
  retry: () => void;
}

/**
 * The blocked, unfinished items with what keeps each blocked, asked once per answer of `blockedStore` (once per burst of changes);
 * while one question runs, later ones become one more. `finished`: the statuses left out, `undefined` before the workflow is there.
 */
export function useBlockers(finished: readonly string[] | undefined): Blockers {
  const [state, setState] = useState<Pick<Blockers, 'items' | 'error'>>({ items: undefined, error: undefined });
  const again = useRef(() => {});
  const key = finished?.join('\n');
  useEffect(() => {
    if (key === undefined) return;
    let live = true;
    let running = false;
    let queued = false;
    const ask = async () => {
      if (running) {
        queued = true;
        return;
      }
      running = true;
      do {
        queued = false;
        const { data, error } = await client.query(BlockedCausesDocument, { finished: key.split('\n') }, { requestPolicy: 'network-only' }).toPromise();
        if (!live) return;
        if (data) setState({ items: data.items, error: undefined });
        // While the connection is lost the last content stays without a message: the indicator says it.
        else if (connection.getState() !== 'stale') setState((last) => ({ items: last.items, error: error?.graphQLErrors[0]?.message ?? error?.message }));
      } while (queued);
      running = false;
    };
    again.current = () => void ask();
    again.current();
    const stop = blockedStore.subscribe(again.current);
    return () => {
      live = false;
      stop();
    };
  }, [key]);
  return { ...state, retry: () => again.current() };
}
