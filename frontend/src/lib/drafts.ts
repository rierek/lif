import type { Draft, ItemPatch, LiveStore } from '@/lib/live-store';
import { mergePatch } from '@/lib/patch-merge';

/**
 * The unsaved edits of the items, one `Draft` per item. They live apart from the live store: the first page needs only the
 * rows, so this module loads with the first write. A change tells the store's listeners through `store.notify`.
 */
export function createDrafts(store: LiveStore) {
  const drafts = new Map<string, Draft>();
  const set = (draft: Draft): void => {
    drafts.set(draft.id, draft);
    store.notify();
  };

  return {
    /** The draft of an item; a new object after every edit, the same one in between. */
    get: (id: string): Draft | undefined => drafts.get(id),
    /** Starts a draft from the row on screen, or returns the one that exists. `undefined` when the item is not in the store. */
    begin(id: string): Draft | undefined {
      const existing = drafts.get(id);
      const row = store.getSnapshot().rows.get(id);
      // A draft without a change holds nothing the user wrote: it starts again from the row on screen.
      if (existing && (Object.keys(existing.patch).length > 0 || !row)) return existing;
      if (!row) return undefined;
      const draft: Draft = { id, baseEtag: row.etag, patch: {} };
      set(draft);
      return draft;
    },
    /** Merges `patch` into the draft; the base etag stays. */
    edit(id: string, patch: ItemPatch): void {
      const draft = drafts.get(id);
      if (!draft) throw new Error(`no draft for ${id}`);
      set({ ...draft, patch: mergePatch(draft.patch, patch) });
    },
    /** Moves the draft onto another base etag (the person chose to keep their change over a foreign one). */
    rebase(id: string, etag: string): void {
      const draft = drafts.get(id);
      if (draft) set({ ...draft, baseEtag: etag });
    },
    /** Replaces the change of the draft; the base etag stays. */
    setPatch(id: string, patch: ItemPatch): void {
      const draft = drafts.get(id);
      if (draft) set({ ...draft, patch });
    },
    /** Drops the draft (the user cancels the edit). */
    discard(id: string): void {
      if (drafts.delete(id)) store.notify();
    },
    /**
     * A save of `saved` succeeded and the server answered with `etag`. That draft is done and goes. An edit made while the save ran
     * stays and moves its base to `etag`: the server holds the saved part now, so the next save must not conflict with it. `rest` is
     * the part of that edit the save did not carry; without it the whole draft stays.
     */
    settle(id: string, saved: Draft, etag: string, rest?: ItemPatch): void {
      const draft = drafts.get(id);
      if (!draft) return;
      const patch = rest ?? draft.patch;
      if (draft === saved || Object.keys(patch).length === 0) drafts.delete(id);
      else drafts.set(id, { ...draft, baseEtag: etag, patch });
      store.notify();
    }
  };
}

export type Drafts = ReturnType<typeof createDrafts>;
