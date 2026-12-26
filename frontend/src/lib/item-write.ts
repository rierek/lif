import type { Draft, ItemPatch, LiveStore, Row } from '@/lib/live-store';
import { ConflictError, type Mutator, NoAnswerError, PartialWriteError } from '@/lib/mutate';
import { createDrafts, type Drafts } from '@/lib/drafts';
import { mergePatch, without, withoutExtraKey, type ListKey } from '@/lib/patch-merge';

const isEmpty = (patch: ItemPatch) => Object.values(patch).every((v) => v === undefined);

/** `patch` without the keys `taken` holds. */
const rest = (patch: ItemPatch, taken: ItemPatch): ItemPatch => Object.fromEntries(Object.entries(patch).filter(([key]) => !(key in taken)));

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

/** True when the row already holds every value of the patch. A patch with a body or extra keys is never settled: the row carries neither. */
export function settledBy(row: Row, patch: ItemPatch): boolean {
  if (patch.body !== undefined || patch.bodyMod !== undefined || patch.setExtra || patch.unsetExtra) return false;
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

/**
 * `row` with the links `patch` removes that only the other item's file lists. A link counts whichever of the two files declares it,
 * so such a removal is not done as long as the other row lists it.
 */
function linked(row: Row, patch: ItemPatch, rows: ReadonlyMap<string, Row>): Row {
  if (!patch.removeBlocking && !patch.removeBlockedBy) return row;
  const theirs = (removed: ItemPatch['removeBlocking'], list: 'blockingIds' | 'blockedByIds') => (removed ?? []).filter((id) => rows.get(id)?.[list].includes(row.id));
  return {
    ...row,
    blockingIds: unique([...row.blockingIds, ...theirs(patch.removeBlocking, 'blockedByIds')]),
    blockedByIds: unique([...row.blockedByIds, ...theirs(patch.removeBlockedBy, 'blockingIds')])
  };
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
    // The extra keys and the body are not in the row: who shows them compares them with what it has read.
    if (patch[key] === undefined || key === 'setExtra' || key === 'unsetExtra' || (key === 'body' && row.body === undefined)) continue;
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
  | { state: 'saving'; left?: true }
  | { state: 'conflict'; differences: Difference[] }
  /** `inPart`: the change is written and a later step failed; the draft holds it no more. */
  | { state: 'failed'; message: string; unanswered?: true; inPart?: true }
  | { state: 'gone'; patch: ItemPatch };

const IDLE: WriteView = { state: 'idle' };
const SAVING: WriteView = { state: 'saving' };
const LEFT: WriteView = { state: 'saving', left: true };
const NO_PATCH: ItemPatch = {};

/**
 * How a save meets a refusal of the server (not a conflict). A write that is done but failed in a later step settles the draft
 * like one that was taken, and is then told the same way as a refusal.
 */
export interface SaveOptions {
  /** `true` keeps the draft and rejects with the server's error (the edit form: the person corrects or cancels); by default the draft goes and the view says why (the one-click status save). */
  keepOnRefusal?: boolean;
  /**
   * `true` drops this write's change on any failure, a conflict included, and rejects with the error: the caller takes back what it
   * showed and says why (a ticked task box). No conflict stands afterwards. While it runs, its change is no unsaved one; what a
   * click asked to write meanwhile follows it as a write of its own, and what was only edited stays.
   */
  dropOnFailure?: boolean;
}

/** What the writer knows about one item besides the draft in the store. */
interface Slot {
  inflight: boolean;
  /** A save was asked for while a write was in flight: send what is waiting when it settles. */
  again: boolean;
  /** The edits made while the write was in flight, kept apart: merged into the draft they could cancel a part the server already holds. */
  waiting: ItemPatch;
  /** The server refused the last write with a conflict. */
  conflicted: boolean;
  failure?: Error;
  /**
   * The server holds `patch` under `etag`, but the row of the store is still the one with etag `stale`: the live event of our own write
   * has not come. Until it does, the patch stays on screen, the row's old etag is no foreign change, and a new edit starts from `etag`.
   */
  landed?: { patch: ItemPatch; stale: string; etag: string };
  /** The versions this writer's own writes made. */
  made?: Set<string>;
  /**
   * The extra keys our own writes changed: from any of the versions `before`, the file is now at `etag`. `reached`: the row has
   * left `before`, so a version of `before` that shows up later is the file put back, not a row that lags behind.
   */
  extra?: { patch: ItemPatch; before: readonly string[]; etag: string; reached: boolean };
  /** The patch of the write in flight. */
  sent?: ItemPatch;
  /** The write in flight drops its change when it fails (`dropOnFailure`). */
  dropping?: boolean;
  /** What `write` was asked for while such a write was in flight: it goes after it, without the edits of an open form. */
  clicked?: ItemPatch;
  /** The person left the write in flight without its answer. */
  left?: boolean;
  /** A save of the form runs, its parent being created included. */
  busy?: boolean;
  /** Saves of the form that wait for the write in flight. */
  idle?: (() => void)[];
  view?: { inputs: unknown[]; value: WriteView };
  shown?: { inputs: unknown[]; value: ItemPatch };
}

export interface ItemWriter {
  /** The state of the item's write. The same object while nothing changed, so `useSyncExternalStore` can read it. */
  view(id: string): WriteView;
  /** The change the screen shows on top of the row: what the server holds but the row lacks, and the draft. */
  pending(id: string): ItemPatch;
  /** True while the draft holds a change the server does not have. A write that landed counts as held, also before its live event. */
  unsaved(id: string): boolean;
  subscribe(fn: () => void): () => void;
  /** The change of the item that is not written, with the version it is based on. */
  draft(id: string): Draft | undefined;
  /** `edit` for a change made on `baseEtag`, before the page ended: a file that changed since is a conflict. */
  restore(id: string, patch: ItemPatch, baseEtag: string): void;
  /** Merges `patch` into the item's draft; nothing is sent. */
  edit(id: string, patch: ItemPatch): void;
  /** Sends the draft, or queues it behind the write in flight. Answers the version the file has after it, when it was written. */
  save(id: string, options?: SaveOptions): Promise<string | undefined>;
  /** `edit`, then `save`. */
  write(id: string, patch: ItemPatch): Promise<string | undefined>;
  /** Drops the draft: the person takes what is stored. */
  reload(id: string): void;
  /** Sends the draft on top of the stored row, overwriting the foreign change. */
  keepMine(id: string, options?: SaveOptions): Promise<string | undefined>;
  /** Takes `keys` out of the draft and out of what waits for the write in flight; the rest of the change stays. */
  drop(id: string, keys: readonly (keyof ItemPatch)[]): void;
  /** Takes the change of one extra key back: the stored value stays, or the one a write in flight holds. */
  forgetExtra(id: string, key: string): void;
  /** The person left the write in flight without its answer: until it is answered the item takes no other write. */
  abandon(id: string): void;
  /** True when a write of this writer made the version `etag`. */
  made(id: string, etag: string): boolean;
  /** A save of the form starts, which may create a parent before it writes; `release` when it has ended. A left one holds the item until then. */
  job(id: string): () => void;
  /** The value of an extra key in the write in flight: what the person's next value is compared with. */
  sendingExtra(id: string, key: string): string | undefined;
  /** The extra keys of our own writes that data read at version `etag` lacks: the row moves before that data is asked again. */
  missingExtra(id: string, etag: string): ItemPatch;
  /** Drops the draft and the message of a failure or of an item that is gone. */
  dismiss(id: string): void;
  /** The newest version this writer knows of the item: the file's after its own write, while the row lags behind; else the row's. */
  version(id: string): string | undefined;
}

export function createItemWriter({ store, mutator, drafts = createDrafts(store) }: { store: LiveStore; mutator: Mutator; drafts?: Drafts }): ItemWriter {
  const slots = new Map<string, Slot>();
  const listeners = new Set<() => void>();
  let detach: (() => void) | undefined;
  let watch: (() => void) | undefined;

  const slot = (id: string): Slot => {
    let s = slots.get(id);
    if (!s) slots.set(id, (s = { inflight: false, again: false, waiting: NO_PATCH, conflicted: false }));
    return s;
  };
  const row = (id: string) => store.getSnapshot().rows.get(id);
  /** The row a pending `patch` is judged against. */
  const against = (r: Row, patch: ItemPatch) => linked(r, patch, store.getSnapshot().rows);
  const notify = () => listeners.forEach((fn) => fn());

  /** What the server holds and the row does not show yet: it ends with the first change of the row. */
  const landedOf = (id: string, s: Slot) => (s.landed && row(id)?.etag === s.landed.stale ? s.landed : undefined);
  const moved = (id: string, s: Slot, r: Row, draft: Draft) => s.conflicted || (r.etag !== draft.baseEtag && !landedOf(id, s));

  function derive(id: string, s: Slot): WriteView {
    if (s.left && (s.inflight || s.busy)) return LEFT;
    if (s.inflight) return SAVING;
    const draft = drafts.get(id);
    const r = row(id);
    if (draft && !r) return { state: 'gone', patch: draft.patch };
    if (s.failure) return { state: 'failed', message: s.failure.message, ...(s.failure instanceof NoAnswerError && { unanswered: true as const }), ...(s.failure instanceof PartialWriteError && { inPart: true as const }) };
    if (!draft || !r || isEmpty(draft.patch)) return IDLE;
    const full = against(r, draft.patch);
    if (moved(id, s, r, draft) && !settledBy(full, draft.patch)) return { state: 'conflict', differences: differences(full, draft.patch) };
    return IDLE;
  }

  /** A store change: forget what the row has caught up with, drop a draft the stored row already satisfies. */
  function reconcile(): void {
    for (const [id, s] of slots) {
      const r = row(id);
      if (!landedOf(id, s)) s.landed = undefined;
      if (s.extra && r && !s.extra.before.includes(r.etag)) s.extra.reached = true;
      const draft = drafts.get(id);
      if (!draft || !r || s.inflight || !moved(id, s, r, draft) || !settledBy(against(r, draft.patch), draft.patch)) continue;
      s.conflicted = false;
      drafts.discard(id);
    }
  }

  function onStore(): void {
    reconcile();
    notify();
  }

  /** `held`: edits of the draft this write does not carry. */
  async function send(id: string, draft: Draft, { keepOnRefusal, dropOnFailure }: SaveOptions, held = NO_PATCH): Promise<string | undefined> {
    const s = slot(id);
    const sentOn = row(id)?.etag;
    s.inflight = true;
    s.again = false;
    s.waiting = held;
    s.failure = undefined;
    s.sent = draft.patch;
    s.dropping = dropOnFailure;
    s.clicked = undefined;
    if (!s.busy) s.left = false;
    notify();
    let refused: { error: unknown } | undefined;
    let written: string | undefined;
    let partial: PartialWriteError | undefined;
    let next: Draft | undefined;
    try {
      const saved = await mutator.updateItem(id, draft.baseEtag, draft.patch).catch((error: unknown) => {
        if (!(error instanceof PartialWriteError) || !error.etag) throw error;
        partial = error;
        return { etag: error.etag };
      });
      s.inflight = false;
      written = saved.etag;
      (s.made ??= new Set()).add(saved.etag);
      const now = row(id);
      // Only a row on the etag the write started on, or on the one it was based on (the live event of our earlier write), waits for the live event of this write; any other etag is a foreign change.
      const ours = now && (now.etag === sentOn || now.etag === draft.baseEtag);
      s.landed = now && now.etag !== saved.etag && ours ? { patch: draft.patch, stale: now.etag, etag: saved.etag } : undefined;
      // Kept while the chain of our own writes holds: each one that starts where the last ended.
      const chain = s.extra?.etag === draft.baseEtag ? s.extra : undefined;
      const { setExtra, unsetExtra } = draft.patch;
      if (chain || setExtra || unsetExtra) {
        const before = [...(chain?.before ?? []), draft.baseEtag];
        s.extra = { patch: mergePatch(chain?.patch ?? NO_PATCH, { setExtra, unsetExtra }), before, etag: saved.etag, reached: now !== undefined && !before.includes(now.etag) };
        // The row must be watched from now on, also while no screen reads this writer.
        watch ??= writer.subscribe(() => {});
      }
      drafts.settle(id, draft, saved.etag, s.waiting); // notifies
      if (!dropOnFailure && s.again) next = drafts.get(id);
      s.waiting = NO_PATCH;
    } catch (error) {
      s.inflight = false;
      const behind = s.waiting;
      s.waiting = NO_PATCH; // the draft holds every edit
      if (error instanceof ConflictError && !dropOnFailure) s.conflicted = true;
      else if (keepOnRefusal) refused = { error };
      else {
        if (dropOnFailure) refused = { error };
        else s.failure = error instanceof Error ? error : new Error(String(error));
        // What was changed meanwhile and nobody asked to send is an open form's: only this write's change goes.
        if ((dropOnFailure || !s.again) && !isEmpty(behind)) drafts.setPatch(id, behind);
        else drafts.discard(id);
      }
    }
    // The waiting edit is a save of its own: its failure is not handed to the caller of this one.
    if (next && !isEmpty(next.patch)) {
      const later = send(id, next, { keepOnRefusal });
      if (!partial) return later;
      written = await later;
    }
    if (partial) {
      if (keepOnRefusal || dropOnFailure) refused = { error: partial };
      // What a write queued behind it was refused with, or its conflict, is the newer news: the person's change is not saved.
      else if (!s.conflicted) s.failure ??= partial;
    }
    s.again = false;
    s.idle?.splice(0).forEach((resume) => resume());
    notify();
    const left = drafts.get(id);
    // After a write that drops: what was clicked behind it goes now, whether that write was taken or not.
    if (dropOnFailure && s.clicked && left) void send(id, { ...left, patch: s.clicked }, {}, rest(left.patch, s.clicked));
    if (refused) throw refused.error;
    return written;
  }

  /** Takes a part out of the draft and out of what waits for the write in flight. */
  function prune(id: string, omit: (patch: ItemPatch) => ItemPatch): void {
    const draft = drafts.get(id);
    if (!draft) return;
    const s = slot(id);
    s.waiting = omit(s.waiting);
    const rest = omit(draft.patch);
    // The draft in flight stays as a shell: its save settles it.
    if (isEmpty(rest) && !s.inflight) {
      s.conflicted = false;
      s.again = false;
      drafts.discard(id); // notifies
    } else drafts.setPatch(id, rest);
    notify();
  }

  const writer: ItemWriter = {
    view(id) {
      const s = slots.get(id);
      if (!s) return IDLE;
      const inputs = [drafts.get(id), row(id), s.inflight, s.failure, s.conflicted, landedOf(id, s), s.left, s.busy];
      if (!s.view || s.view.inputs.some((v, i) => v !== inputs[i])) s.view = { inputs, value: derive(id, s) };
      return s.view.value;
    },
    pending(id) {
      const s = slots.get(id);
      const landed = s && landedOf(id, s);
      const draft = drafts.get(id);
      if (!s || (!landed && !draft)) return NO_PATCH;
      if (!s.shown || s.shown.inputs[0] !== landed || s.shown.inputs[1] !== draft) {
        s.shown = { inputs: [landed, draft], value: mergePatch(landed?.patch ?? NO_PATCH, draft?.patch ?? NO_PATCH) };
      }
      return s.shown.value;
    },
    unsaved(id) {
      const s = slots.get(id);
      const draft = drafts.get(id);
      const r = row(id);
      // The change of a click on its way (a ticked box and what was clicked behind it) is nobody's to save.
      const patch = draft && (s?.inflight && s.dropping ? rest(s.waiting, s.clicked ?? NO_PATCH) : draft.patch);
      if (!patch || isEmpty(patch)) return false;
      return !r || !settledBy(applyPatch(against(r, patch), (s && landedOf(id, s)?.patch) ?? NO_PATCH), patch);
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
    draft: (id) => drafts.get(id),
    restore(id, patch, baseEtag) {
      writer.edit(id, patch);
      drafts.rebase(id, baseEtag); // notifies
    },
    edit(id, patch) {
      const draft = drafts.begin(id);
      if (!draft) return; // not in the store: nothing to base an edit on
      const s = slot(id);
      const landed = landedOf(id, s);
      // A change of the person that starts before the live event of the last write: the row on screen still has the old etag, the file the new one.
      if (landed && Object.keys(draft.patch).length === 0 && draft.baseEtag === landed.stale) drafts.rebase(id, landed.etag);
      s.failure = undefined;
      if (s.inflight) s.waiting = mergePatch(s.waiting, patch);
      drafts.edit(id, patch); // notifies
    },
    async save(id, options = {}) {
      const { keepOnRefusal } = options;
      const s = slot(id);
      if (s.inflight) {
        // The form's save answers for its own change: it goes after the write in flight, and not at all when that one was not taken.
        if (keepOnRefusal) {
          await new Promise<void>((resume) => (s.idle ??= []).push(resume));
          return s.failure || s.conflicted ? undefined : writer.save(id, { keepOnRefusal });
        }
        s.again = true;
        return;
      }
      const draft = drafts.get(id);
      if (s.conflicted || !draft || isEmpty(draft.patch)) return;
      return send(id, draft, options);
    },
    write(id, patch) {
      const s = slot(id);
      if (s.inflight && s.dropping) s.clicked = mergePatch(s.clicked ?? NO_PATCH, patch);
      writer.edit(id, patch);
      return writer.save(id);
    },
    reload: (id) => writer.dismiss(id),
    drop: (id, keys) => prune(id, (patch) => Object.fromEntries(Object.entries(patch).filter(([key]) => !keys.includes(key as keyof ItemPatch)))),
    abandon(id) {
      const s = slots.get(id);
      if (!s?.inflight && !s?.busy) return;
      s.left = true;
      notify();
    },
    made: (id, etag) => slots.get(id)?.made?.has(etag) ?? false,
    job(id) {
      const s = slot(id);
      s.busy = true;
      return () => {
        s.busy = false;
        if (!s.inflight) s.left = false;
        notify();
      };
    },
    sendingExtra(id, key) {
      const s = slots.get(id);
      return s?.inflight ? s.sent?.setExtra?.find((entry) => entry.key === key)?.value : undefined;
    },
    forgetExtra(id, key) {
      const value = writer.sendingExtra(id, key);
      const draft = drafts.get(id);
      if (value === undefined || !draft) return prune(id, (patch) => withoutExtraKey(patch, key));
      const s = slot(id);
      // The write holds this value: the draft shows it, and nothing more waits.
      s.waiting = withoutExtraKey(s.waiting, key);
      drafts.setPatch(id, mergePatch(draft.patch, { setExtra: [{ key, value }] }));
      notify();
    },
    missingExtra(id, etag) {
      const extra = slots.get(id)?.extra;
      const now = row(id)?.etag;
      // Only while the row has not caught up with our write, or still holds it.
      if (!extra?.before.includes(etag) || now === undefined) return NO_PATCH;
      return now === extra.etag || (!extra.reached && extra.before.includes(now)) ? extra.patch : NO_PATCH;
    },
    async keepMine(id, options) {
      const s = slot(id);
      const r = row(id);
      if (!r || !drafts.get(id)) return;
      s.conflicted = false;
      drafts.rebase(id, r.etag); // notifies
      return writer.save(id, options);
    },
    version(id) {
      const s = slots.get(id);
      return (s && landedOf(id, s)?.etag) ?? row(id)?.etag;
    },
    dismiss(id) {
      const s = slot(id);
      s.conflicted = false;
      s.failure = undefined;
      s.again = false;
      // A click on its way is not dropped: the ticked box stays on screen, and what was clicked behind it still follows.
      const click = s.inflight && s.dropping;
      s.waiting = (click && s.clicked) || NO_PATCH;
      if (click) drafts.setPatch(id, mergePatch(s.sent!, s.waiting));
      else drafts.discard(id);
      notify();
    }
  };
  return writer;
}
