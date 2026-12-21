import { useSyncExternalStore } from 'react';
import type { Client } from 'urql';
import { BlockedIdsDocument } from '@/graphql/generated';
import { liveStore, type LiveStore, type Row } from '@/lib/live-store';

type FetchIds = () => Promise<readonly string[]>;

const NONE: ReadonlySet<string> = new Set();

const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((id) => b.has(id));

/**
 * The IDs the server judges blocked. The app never works the blocked rule out itself: `refresh` asks the server.
 * Calls that arrive while a fetch runs collapse into one more fetch afterwards, so a burst costs two requests at most.
 * Listeners hear it once the burst has ended; `isSettled` is false until then.
 * A failed fetch keeps the last set; the next change (or the snapshot after a reconnect) asks again.
 */
export function createBlockedStore() {
  let ids = NONE;
  let settled = false;
  let running = false;
  let again = false;
  const listeners = new Set<() => void>();
  return {
    getIds: (): ReadonlySet<string> => ids,
    /** True once the first fetch has ended, with an answer or an error, and no fetch runs or waits: the set answers for the rows on screen. */
    isSettled: (): boolean => settled && !running,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async refresh(fetchIds: FetchIds): Promise<void> {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        do {
          again = false;
          try {
            const next = new Set(await fetchIds());
            if (!same(ids, next)) ids = next;
          } catch {
            // keep the last set; a refresh queued meanwhile still runs
          }
        } while (again);
      } finally {
        // One notice per burst: a view that asks the server in turn must not see a half-way set.
        running = false;
        settled = true;
        listeners.forEach((fn) => fn());
      }
    }
  };
}

export const blockedStore = createBlockedStore();

/**
 * Refreshes the set once per publish of the rows (at most once per frame). The first publish is the initial snapshot, so
 * there is no request before it; rows already there (a restart) are looked at now. Returns the stop.
 */
export function startBlockedStore(client: Client, live: LiveStore = liveStore, store = blockedStore): () => void {
  const fetchIds = () => fetchBlocked(client);
  let rows = live.getSnapshot().rows;
  const stop = live.subscribe(() => {
    const next = live.getSnapshot().rows;
    if (next === rows) return; // a draft changed, not the items
    rows = next;
    void store.refresh(fetchIds);
  });
  if (rows.size > 0) void store.refresh(fetchIds);
  return stop;
}

/** Whether the server judges the item blocked; the component re-renders only when this answer changes. */
export function useBlocked(id: string): boolean {
  return useSyncExternalStore(blockedStore.subscribe, () => blockedStore.getIds().has(id));
}

/** The IDs the server judges blocked, for the counts of the Blocked field: the component re-renders when the set changes. */
export function useBlockedIds(): ReadonlySet<string> {
  return useSyncExternalStore(blockedStore.subscribe, blockedStore.getIds);
}

/**
 * The IDs of the items that actively block another one: not in an archive status, and either listing a target in `blocking` or listed
 * in another item's `blocked_by` (both link directions count, as in `ActiveBlocking` of the server). The counts of the Blocking field.
 */
export function blockingIds(rows: readonly Row[], isArchive: (status: string) => boolean): Set<string> {
  const listed = new Set(rows.flatMap((row) => row.blockedByIds));
  return new Set(rows.filter((row) => !isArchive(row.status) && (row.blockingIds.length > 0 || listed.has(row.id))).map((row) => row.id));
}

/** Whether the first answer of the server is in; a view that mirrors the blocked rule waits for it before it asks for more. */
export function useBlockedSettled(): boolean {
  return useSyncExternalStore(blockedStore.subscribe, blockedStore.isSettled);
}

async function fetchBlocked(client: Client): Promise<readonly string[]> {
  const result = await client.query(BlockedIdsDocument, {}, { requestPolicy: 'network-only' });
  if (!result.data) throw result.error ?? new Error('blocked: no data');
  return result.data.items.map((item) => item.id);
}
