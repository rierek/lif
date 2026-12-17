import type { Client } from 'urql';
import { ChangeType, ItemChangedDocument, type ItemRowFragment } from '@/graphql/generated';

export type Row = ItemRowFragment;

/** One `itemChanged` event, row fields only. */
export interface ChangeEvent {
  type: ChangeType;
  itemId: string;
  item?: Row | null;
  items?: readonly Row[] | null;
}

/** One immutable view of the store: a new object per publish, so `useSyncExternalStore` sees it. */
export interface Snapshot {
  /** Bumps with every publish. */
  version: number;
  /** The row set. Never mutated after it is published: a new Map per publish. */
  rows: ReadonlyMap<string, Row>;
  /** The type of the last applied event; `connecting` before the first. */
  last: ChangeType | 'connecting';
}

type Schedule = (run: () => void) => unknown;

/**
 * The items of the project in one Map outside React.
 *
 * - INITIAL_SNAPSHOT replaces the Map and publishes at once (it is the one big step; waiting a frame would only delay the rows).
 * - CREATED, UPDATED and DELETED queue. One scheduled run applies the whole queue to one copy of the Map and publishes once,
 *   so a burst of file writes costs one copy and one render per frame, not one per event.
 */
export function createLiveStore(schedule: Schedule = (run) => requestAnimationFrame(run)) {
  let snapshot: Snapshot = { version: 0, rows: new Map(), last: 'connecting' };
  let queue: ChangeEvent[] = [];
  let scheduled = false;
  const listeners = new Set<() => void>();

  function publish(rows: ReadonlyMap<string, Row>, last: ChangeType): void {
    snapshot = { version: snapshot.version + 1, rows, last };
    listeners.forEach((fn) => fn());
  }

  function flush(): void {
    scheduled = false;
    if (queue.length === 0) return; // a snapshot overtook the run
    const events = queue;
    queue = [];
    const rows = new Map(snapshot.rows);
    for (const event of events) {
      if (event.type === ChangeType.Deleted) rows.delete(event.itemId);
      else if (event.item) rows.set(event.item.id, event.item);
    }
    publish(rows, events[events.length - 1].type);
  }

  return {
    getSnapshot: (): Snapshot => snapshot,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    push(event: ChangeEvent): void {
      if (event.type === ChangeType.InitialSnapshot) {
        performance.mark('lif:snapshot-frame');
        queue = []; // events of the old subscription are older than the snapshot
        const rows = new Map<string, Row>();
        for (const row of event.items ?? []) rows.set(row.id, row);
        publish(rows, event.type);
        performance.mark('lif:snapshot-built');
        return;
      }
      queue.push(event);
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    }
  };
}

export type LiveStore = ReturnType<typeof createLiveStore>;

export const liveStore = createLiveStore();

/** Opens the `itemChanged` subscription; urql carries it, graphql-ws reconnects it. Returns the unsubscribe. */
export function startLiveStore(client: Client, store: LiveStore = liveStore): () => void {
  const { unsubscribe } = client.subscription(ItemChangedDocument, {}).subscribe((result) => {
    if (result.data) store.push(result.data.itemChanged);
  });
  return unsubscribe;
}
