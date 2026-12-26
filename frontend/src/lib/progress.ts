// The progress of every item that holds work, as the core counts it (subscription `progressChanged`), live. One subscription for the whole
// app, open while somebody shows numbers; the last answer stays while the connection is away. Only lazy code imports it.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { stringifyDocument } from 'urql';
import { ProgressChangedDocument, type ProgressChangedSubscription } from '@/graphql/views/generated';
import { wsClient } from '@/lib/client';
import { createIdSetStore } from '@/lib/query-ids';

export type Progress = ProgressChangedSubscription['itemIdsChanged'][number];
export type ProgressById = ReadonlyMap<string, Progress>;

// The store of the ID sets fits: one subscription without variables, tried again when the socket drops it.
const store = createIdSetStore<true, Progress>((_, sink) => wsClient.subscribe({ query: stringifyDocument(ProgressChangedDocument) }, sink));
let users = 0;

/** The numbers by item ID; `null` before the first answer and while `enabled` is false for every caller. */
export function useProgress(enabled = true): ProgressById | null {
  const { ids } = useSyncExternalStore(store.subscribe, store.getState);
  useEffect(() => {
    if (!enabled) return;
    if (users++ === 0) store.setFilter(true);
    return () => {
      if (--users === 0) store.stop();
    };
  }, [enabled]);
  return useMemo(() => (ids ? new Map(ids.map((entry) => [entry.id, entry])) : null), [ids]);
}
