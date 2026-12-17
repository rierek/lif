import { useSyncExternalStore } from 'react';
import { connection } from '@/lib/client';
import type { ConnectionState } from '@/lib/connection';
import { liveStore, type Row, type Snapshot } from '@/lib/live-store';

/** The whole store view; changes at most once per frame. */
export function useSnapshot(): Snapshot {
  return useSyncExternalStore(liveStore.subscribe, liveStore.getSnapshot);
}

/** One row; the reference stays the same until that row changes. */
export function useItem(id: string): Row | undefined {
  return useSyncExternalStore(liveStore.subscribe, () => liveStore.getSnapshot().rows.get(id));
}

/** The state of the live feed: `live`, `stale` or `read-only`. */
export function useConnectionState(): ConnectionState {
  return useSyncExternalStore(connection.subscribe, connection.getState);
}

/** True once the store holds the first snapshot (or any row): an absent item is then really absent. */
export function useStoreLoaded(): boolean {
  const { rows } = useSnapshot();
  const live = useConnectionState() === 'live';
  return rows.size > 0 || live;
}
