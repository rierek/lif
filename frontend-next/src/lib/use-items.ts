import { useSyncExternalStore } from 'react';
import { liveStore, type Row, type Snapshot } from '@/lib/live-store';

/** The whole store view; changes at most once per frame. */
export function useSnapshot(): Snapshot {
  return useSyncExternalStore(liveStore.subscribe, liveStore.getSnapshot);
}

/** One row; the reference stays the same until that row changes. */
export function useItem(id: string): Row | undefined {
  return useSyncExternalStore(liveStore.subscribe, () => liveStore.getSnapshot().rows.get(id));
}
