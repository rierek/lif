import type { Draft, ItemPatch, LiveStore, Row } from '@/lib/live-store';
import { ConflictError, type Mutator } from '@/lib/mutate';

/** The add and remove lists of a patch: a later change of one list cancels the earlier opposite one. */
const LISTS = [
  ['addTags', 'removeTags'],
  ['addBlocking', 'removeBlocking'],
  ['addBlockedBy', 'removeBlockedBy']
] as const;

type ListKey = (typeof LISTS)[number][number];
const LIST_KEYS = new Set<string>(LISTS.flat());

const without = (list: readonly string[] | null | undefined, drop: readonly string[] | null | undefined) =>
  (list ?? []).filter((v) => !(drop ?? []).includes(v));

/**
 * The patch that has the effect of `a`, then `b`. A later scalar wins. The add and remove lists add up, and a value that one
 * list adds and the other removes is in neither: a tag added and then removed is no change, and neither is a tag removed and added again.
 */
export function mergePatch(a: ItemPatch, b: ItemPatch): ItemPatch {
  const out: Record<string, unknown> = {};
  for (const source of [a, b]) {
    for (const [key, value] of Object.entries(source)) {
      if (value !== undefined && !LIST_KEYS.has(key)) out[key] = value;
    }
  }
  for (const [add, remove] of LISTS) {
    const merged = {
      [add]: [...without(a[add], b[remove]), ...without(b[add], a[remove]).filter((v) => !(a[add] ?? []).includes(v))],
      [remove]: [...without(a[remove], b[add]), ...without(b[remove], a[add]).filter((v) => !(a[remove] ?? []).includes(v))]
    } as Record<ListKey, string[]>;
    for (const key of [add, remove]) if (merged[key].length > 0) out[key] = merged[key];
  }
  return out as ItemPatch;
}

const isEmpty = (patch: ItemPatch) => Object.values(patch).every((v) => v === undefined);

const unique = (list: readonly string[]) => [...new Set(list)];

/** A row field a patch key changes. `body` and `bodyMod` are not row fields. */
function listOf(row: Row, patch: ItemPatch, set: 'tags' | 'blockingIds' | 'blockedByIds', add: ListKey, remove: ListKey): string[] {
  const base = set === 'tags' && patch.tags ? patch.tags : row[set];
  return unique([...without(base, patch[remove]), ...(patch[add] ?? [])]);
}

/** The row as it will look after the write of `patch`. */
export function applyPatch(row: Row, patch: ItemPatch): Row {
  if (isEmpty(patch)) return row;
  return {
    ...row,
    title: patch.title ?? row.title,
    status: patch.status ?? row.status,
    type: patch.type ?? row.type,
    priority: patch.priority === undefined ? row.priority : (patch.priority ?? ''),
    order: patch.order ?? row.order,
    parentId: patch.parent === undefined ? row.parentId : patch.parent || null,
    tags: listOf(row, patch, 'tags', 'addTags', 'removeTags'),
    blockingIds: listOf(row, patch, 'blockingIds', 'addBlocking', 'removeBlocking'),
    blockedByIds: listOf(row, patch, 'blockedByIds', 'addBlockedBy', 'removeBlockedBy')
  };
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** True when the row already holds every value of the patch. A patch with a body is never settled: the row does not carry the body. */
export function settledBy(row: Row, patch: ItemPatch): boolean {
  if (patch.body !== undefined || patch.bodyMod !== undefined) return false;
  const after = applyPatch(row, patch);
  return (
    after.title === row.title &&
    after.status === row.status &&
    after.type === row.type &&
    after.priority === row.priority &&
    after.order === row.order &&
    after.parentId === row.parentId &&
    same(after.tags, row.tags) &&
    same(after.blockingIds, row.blockingIds) &&
    same(after.blockedByIds, row.blockedByIds)
  );
}

/** One field the patch changes: its value on disk and the value the person wants. */
export interface Difference {
  field: string;
  disk: string;
  pending: string;
}

const LABELS: Record<string, string> = { parent: 'parent', parentId: 'parent' };

/** The fields of `patch` whose pending value is not the one on disk. A row that carries a `body` gets it compared too. */
export function differences(row: Row & { body?: string }, patch: ItemPatch): Difference[] {
  const after: Record<string, unknown> = { ...applyPatch(row, patch), ...(patch.body === undefined ? {} : { body: patch.body }) };
  const fields = new Set<string>();
  for (const key of Object.keys(patch) as (keyof ItemPatch)[]) {
    if (patch[key] === undefined) continue;
    if (key === 'addTags' || key === 'removeTags' || key === 'tags') fields.add('tags');
    else if (key === 'addBlocking' || key === 'removeBlocking') fields.add('blockingIds');
    else if (key === 'addBlockedBy' || key === 'removeBlockedBy') fields.add('blockedByIds');
    else fields.add(key === 'parent' ? 'parentId' : key);
  }
  const text = (value: unknown) => (Array.isArray(value) ? value.join(', ') : value == null ? '' : String(value));
  const before = row as Record<string, unknown>;
  return [...fields]
    .map((key) => ({ field: LABELS[key] ?? (key === 'blockingIds' ? 'blocking' : key === 'blockedByIds' ? 'blocked by' : key), disk: text(before[key]), pending: text(after[key]) }))
    .filter((d) => d.disk !== d.pending);
}

/** What the writer says about one item. */
export type WriteView =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'conflict'; differences: Difference[] }
  | { state: 'failed'; message: string }
  | { state: 'gone'; patch: ItemPatch };

const IDLE: WriteView = { state: 'idle' };
const SAVING: WriteView = { state: 'saving' };
const NO_PATCH: ItemPatch = {};

/** What the writer knows about one item besides the draft in the store. */
interface Slot {
  inflight: boolean;
  /** A save was asked for while a write was in flight: send what is waiting when it settles. */
  again: boolean;
  /** The edits made while the write was in flight, kept apart: merged into the draft they could cancel a part the server already holds. */
  waiting: ItemPatch;
  /** The server refused the last write with a conflict. */
  conflicted: boolean;
  failure?: string;
  /**
   * The server holds `patch`, but the row of the store is still the one with etag `stale`: the live event of our own write has not come.
   * Until it does, the patch stays on screen and the row's old etag is no foreign change.
   */
  landed?: { patch: ItemPatch; stale: string };
  view?: { inputs: unknown[]; value: WriteView };
  shown?: { inputs: unknown[]; value: ItemPatch };
}

export interface ItemWriter {
  /** The state of the item's write. The same object while nothing changed, so `useSyncExternalStore` can read it. */
  view(id: string): WriteView;
  /** The change the screen shows on top of the row: what the server holds but the row lacks, and the draft. */
  pending(id: string): ItemPatch;
  subscribe(fn: () => void): () => void;
  /** Merges `patch` into the item's draft; nothing is sent. */
  edit(id: string, patch: ItemPatch): void;
  /** Sends the draft, or queues it behind the write in flight. */
  save(id: string): Promise<void>;
  /** `edit`, then `save`. */
  write(id: string, patch: ItemPatch): Promise<void>;
  /** Drops the draft: the person takes what is stored. */
  reload(id: string): void;
  /** Sends the draft on top of the stored row, overwriting the foreign change. */
  keepMine(id: string): Promise<void>;
  /** Drops the draft and the message of a failure or of an item that is gone. */
  dismiss(id: string): void;
}

export function createItemWriter({ store, mutator }: { store: LiveStore; mutator: Mutator }): ItemWriter {
  const slots = new Map<string, Slot>();
  const listeners = new Set<() => void>();
  let detach: (() => void) | undefined;

  const slot = (id: string): Slot => {
    let s = slots.get(id);
    if (!s) slots.set(id, (s = { inflight: false, again: false, waiting: NO_PATCH, conflicted: false }));
    return s;
  };
  const row = (id: string) => store.getSnapshot().rows.get(id);
  const notify = () => listeners.forEach((fn) => fn());

  /** What the server holds and the row does not show yet: it ends with the first change of the row. */
  const landedOf = (id: string, s: Slot) => (s.landed && row(id)?.etag === s.landed.stale ? s.landed : undefined);
  const moved = (id: string, s: Slot, r: Row, draft: Draft) => s.conflicted || (r.etag !== draft.baseEtag && !landedOf(id, s));

  function derive(id: string, s: Slot): WriteView {
    if (s.inflight) return SAVING;
    const draft = store.getDraft(id);
    const r = row(id);
    if (draft && !r) return { state: 'gone', patch: draft.patch };
    if (s.failure !== undefined) return { state: 'failed', message: s.failure };
    if (!draft || !r || isEmpty(draft.patch)) return IDLE;
    if (moved(id, s, r, draft) && !settledBy(r, draft.patch)) return { state: 'conflict', differences: differences(r, draft.patch) };
    return IDLE;
  }

  /** A store change: forget what the row has caught up with, drop a draft the stored row already satisfies. */
  function reconcile(): void {
    for (const [id, s] of slots) {
      const r = row(id);
      if (!landedOf(id, s)) s.landed = undefined;
      const draft = store.getDraft(id);
      if (!draft || !r || s.inflight || !moved(id, s, r, draft) || !settledBy(r, draft.patch)) continue;
      s.conflicted = false;
      store.discardDraft(id);
    }
  }

  function onStore(): void {
    reconcile();
    notify();
  }

  async function send(id: string, draft: Draft): Promise<void> {
    const s = slot(id);
    s.inflight = true;
    s.again = false;
    s.waiting = NO_PATCH;
    s.failure = undefined;
    notify();
    try {
      const saved = await mutator.updateItem(id, draft.baseEtag, draft.patch);
      s.inflight = false;
      const now = row(id);
      s.landed = now && now.etag !== saved.etag ? { patch: draft.patch, stale: now.etag } : undefined;
      store.settleDraft(id, draft, saved.etag, s.waiting); // notifies
      const next = store.getDraft(id);
      s.waiting = NO_PATCH;
      if (s.again && next && !isEmpty(next.patch)) return send(id, next);
    } catch (error) {
      s.inflight = false;
      s.waiting = NO_PATCH; // the draft holds every edit
      if (error instanceof ConflictError) s.conflicted = true;
      else {
        s.failure = error instanceof Error ? error.message : String(error);
        store.discardDraft(id);
      }
    }
    s.again = false;
    notify();
  }

  const writer: ItemWriter = {
    view(id) {
      const s = slots.get(id);
      if (!s) return IDLE;
      const inputs = [store.getDraft(id), row(id), s.inflight, s.failure, s.conflicted, landedOf(id, s)];
      if (!s.view || s.view.inputs.some((v, i) => v !== inputs[i])) s.view = { inputs, value: derive(id, s) };
      return s.view.value;
    },
    pending(id) {
      const s = slots.get(id);
      const landed = s && landedOf(id, s);
      const draft = store.getDraft(id);
      if (!s || (!landed && !draft)) return NO_PATCH;
      if (!s.shown || s.shown.inputs[0] !== landed || s.shown.inputs[1] !== draft) {
        s.shown = { inputs: [landed, draft], value: mergePatch(landed?.patch ?? NO_PATCH, draft?.patch ?? NO_PATCH) };
      }
      return s.shown.value;
    },
    subscribe(fn) {
      listeners.add(fn);
      detach ??= store.subscribe(onStore);
      return () => {
        listeners.delete(fn);
        if (listeners.size === 0) {
          detach?.();
          detach = undefined;
        }
      };
    },
    edit(id, patch) {
      if (!store.beginDraft(id)) return; // not in the store: nothing to base an edit on
      const s = slot(id);
      s.failure = undefined;
      if (s.inflight) s.waiting = mergePatch(s.waiting, patch);
      store.editDraft(id, patch); // notifies
    },
    async save(id) {
      const s = slot(id);
      if (s.inflight) {
        s.again = true;
        return;
      }
      const draft = store.getDraft(id);
      if (s.conflicted || !draft || isEmpty(draft.patch)) return;
      await send(id, draft);
    },
    write(id, patch) {
      writer.edit(id, patch);
      return writer.save(id);
    },
    reload: (id) => writer.dismiss(id),
    async keepMine(id) {
      const s = slot(id);
      const r = row(id);
      if (!r || !store.getDraft(id)) return;
      s.conflicted = false;
      store.rebaseDraft(id, r.etag); // notifies
      await writer.save(id);
    },
    dismiss(id) {
      const s = slot(id);
      s.conflicted = false;
      s.failure = undefined;
      s.again = false;
      s.waiting = NO_PATCH;
      store.discardDraft(id);
      notify();
    }
  };
  return writer;
}
