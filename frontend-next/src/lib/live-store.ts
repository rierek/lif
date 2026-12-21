import { ChangeType, type ItemRowFragment } from '@/graphql/generated';
import type { UpdateItemInput } from '@/graphql/writes/generated';
import { mergePatch } from '@/lib/patch-merge';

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
  /** The row set. Never mutated after it is published: a new Map per publish. */
  rows: ReadonlyMap<string, Row>;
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

/** A hidden tab pauses requestAnimationFrame, so there a timer flushes the queue. */
const HIDDEN_FLUSH_MS = 250;
export const frameOrTimer: Schedule = (run) => (document.hidden ? setTimeout(run, HIDDEN_FLUSH_MS) : requestAnimationFrame(run));

/**
 * The items of the project in one Map outside React.
 *
 * - INITIAL_SNAPSHOT replaces the Map and publishes at once (it is the one big step; waiting a frame would only delay the rows).
 * - CREATED, UPDATED and DELETED queue, one event per item (the last one wins), so the queue never outgrows the item count,
 *   also while a hidden tab delays the run. One scheduled run applies the queue to one copy of the Map and publishes once,
 *   so a burst of file writes costs one copy and one render per frame, not one per event.
 */
export function createLiveStore(schedule: Schedule = frameOrTimer) {
  let snapshot: Snapshot = { rows: new Map() };
  let queue = new Map<string, ChangeEvent>();
  let scheduled = false;
  const listeners = new Set<() => void>();
  const drafts = new Map<string, Draft>();

  function publish(rows: ReadonlyMap<string, Row>): void {
    snapshot = { rows };
    listeners.forEach((fn) => fn());
  }

  function flush(): void {
    scheduled = false;
    if (queue.size === 0) return; // a snapshot overtook the run
    const events = queue;
    queue = new Map();
    const rows = new Map(snapshot.rows);
    for (const event of events.values()) {
      if (event.type === ChangeType.Deleted) rows.delete(event.itemId);
      else rows.set(event.itemId, event.item!); // push() queued no event without an item
    }
    publish(rows);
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
      const row = snapshot.rows.get(id);
      // A draft without a change holds nothing the user wrote: it starts again from the row on screen.
      if (existing && (Object.keys(existing.patch).length > 0 || !row)) return existing;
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
      drafts.set(id, { ...draft, patch: mergePatch(draft.patch, patch) });
      listeners.forEach((fn) => fn());
    },
    /** Moves the draft onto another base etag (the person chose to keep their change over a foreign one). */
    rebaseDraft(id: string, etag: string): void {
      const draft = drafts.get(id);
      if (!draft) return;
      drafts.set(id, { ...draft, baseEtag: etag });
      listeners.forEach((fn) => fn());
    },
    /** Replaces the change of the draft; the base etag stays. */
    setDraftPatch(id: string, patch: ItemPatch): void {
      const draft = drafts.get(id);
      if (!draft) return;
      drafts.set(id, { ...draft, patch });
      listeners.forEach((fn) => fn());
    },
    /** Drops the draft (the user cancels the edit). */
    discardDraft(id: string): void {
      if (drafts.delete(id)) listeners.forEach((fn) => fn());
    },
    /**
     * A save of `saved` succeeded and the server answered with `etag`. That draft is done and goes. An edit made while the save ran
     * stays and moves its base to `etag`: the server holds the saved part now, so the next save must not conflict with it. `rest` is
     * the part of that edit the save did not carry; without it the whole draft stays.
     */
    settleDraft(id: string, saved: Draft, etag: string, rest?: ItemPatch): void {
      const draft = drafts.get(id);
      if (!draft) return;
      const patch = rest ?? draft.patch;
      if (draft === saved || Object.keys(patch).length === 0) drafts.delete(id);
      else drafts.set(id, { ...draft, baseEtag: etag, patch });
      listeners.forEach((fn) => fn());
    },
    push(event: ChangeEvent): void {
      if (event.type === ChangeType.InitialSnapshot) {
        performance.mark('lif:snapshot-frame');
        queue = new Map(); // events of the old subscription are older than the snapshot
        const rows = new Map<string, Row>();
        for (const row of event.items ?? []) rows.set(row.id, row);
        publish(rows);
        performance.mark('lif:snapshot-built');
        return;
      }
      if (event.type !== ChangeType.Deleted && !event.item) return; // nothing to apply
      queue.delete(event.itemId); // the order of the Map is the order of the last events
      queue.set(event.itemId, event);
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    }
  };
}

export type LiveStore = ReturnType<typeof createLiveStore>;

export const liveStore = createLiveStore();
