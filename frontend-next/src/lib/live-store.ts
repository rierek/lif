import { ChangeType, type ItemRowFragment, type UpdateItemInput } from '@/graphql/generated';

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

/** What a draft may change; the etag is not part of it, the draft carries its own. */
export type ItemPatch = Omit<UpdateItemInput, 'ifMatch'>;

/**
 * An unsaved edit of one item. It belongs to the user, not to the feed: a live event updates the row and leaves the draft
 * alone. `baseEtag` is the etag of the row the user started from; a save sends it, so an item that moved on meanwhile
 * answers with the server's conflict error instead of being overwritten.
 */
export interface Draft {
  readonly id: string;
  readonly baseEtag: string;
  readonly patch: Readonly<ItemPatch>;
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
  const drafts = new Map<string, Draft>();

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
    /** The draft of an item; a new object after every edit, the same one in between. */
    getDraft: (id: string): Draft | undefined => drafts.get(id),
    /** Starts a draft from the row on screen, or returns the one that exists. `undefined` when the item is not in the store. */
    beginDraft(id: string): Draft | undefined {
      const existing = drafts.get(id);
      if (existing) return existing;
      const row = snapshot.rows.get(id);
      if (!row) return undefined;
      const draft: Draft = { id, baseEtag: row.etag, patch: {} };
      drafts.set(id, draft);
      listeners.forEach((fn) => fn());
      return draft;
    },
    /** Merges `patch` into the draft; the base etag stays. */
    editDraft(id: string, patch: ItemPatch): void {
      const draft = drafts.get(id);
      if (!draft) throw new Error(`no draft for ${id}`);
      drafts.set(id, { ...draft, patch: { ...draft.patch, ...patch } });
      listeners.forEach((fn) => fn());
    },
    /** Drops the draft, but only the one the caller saw: an edit made while a save ran stays. */
    discardDraft(id: string, only?: Draft): void {
      const draft = drafts.get(id);
      if (!draft || (only && draft !== only)) return;
      drafts.delete(id);
      listeners.forEach((fn) => fn());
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
