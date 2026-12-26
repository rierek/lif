import { useCallback, useEffect, useRef, useState } from 'react';
import { endUndoMessage } from '@/components/ui/toast';
import { ArchivedIdsDocument } from '@/graphql/writes/generated';
import { client } from '@/lib/client';
import { liveStore, type Row } from '@/lib/live-store';
import { BatchError, type ItemChange } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { linkIndex, outcomeOf, undoOutcome, type BulkOutcome, type Created } from './bulk-model';
import { afterPatch, inverseChanges, withLinks } from './undo';

/** A pick closes its list, so the second click of a double click would land on the row that was under it. */
function dropSecondClick() {
  const stop = (event: MouseEvent) => {
    if (event.detail < 2) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const end = new AbortController();
  for (const type of ['mousedown', 'mouseup', 'click', 'dblclick'] as const) document.addEventListener(type, stop, { capture: true, signal: end.signal });
  // The longest gap a system takes for a double click.
  setTimeout(() => end.abort(), 500);
}

/** Builds the changes of one action from the rows that were checked when it started; "Apply again" builds them anew. `created` is the item the action made first. */
export type Build = (rows: readonly Row[], created?: Created) => ItemChange[];

/** Makes the item an action needs before it writes the rows; it throws the server's refusal. */
export type Create = () => Promise<Created>;

/** The sentence about a change that wrote `count` items. */
export type Said = (count: number, was: readonly Row[]) => string | undefined;

/** What takes the last bulk change back: the changes that set the written rows to their state before, and the parent the change created. */
interface Undoable {
  changes: ItemChange[];
  created?: Created;
}

/** The row our last write of an item left, and the etags our writes started from on the way there. */
interface Own {
  before: readonly string[];
  row: Row;
}

/**
 * Runs bulk writes of the checked `rows`: one `updateItems` at a time, then the outcome to show. The rows stay checked.
 * `again` repeats the last action on the current rows. `undo` (set while the last change wrote an item) takes that change back.
 */
export function useBulkRun(rows: readonly Row[]) {
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);
  const last = useRef<{ build: Build; created?: Created; said?: Said } | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  // The live list may lag behind our own writes: a row still on an etag we wrote on top of is no foreign change, so the next write
  // takes the row we left. An entry ends once the list's row has moved past those etags, so a file put back later counts as it is.
  const own = useRef(new Map<string, Own>());
  // The titles of the rows it wrote: an Archive takes them out of the list, and a refused Undo still has to name them.
  const titles = useRef(new Map<string, string>());
  const titleOf = useCallback((id: string) => titles.current.get(id), []);
  const settle = useCallback(() => {
    const { rows } = liveStore.getSnapshot();
    for (const [id, mine] of own.current) if (!mine.before.includes(rows.get(id)?.etag ?? '')) own.current.delete(id);
  }, []);
  useEffect(() => liveStore.subscribe(settle), [settle]);
  const newest = useCallback((row: Row) => {
    const mine = own.current.get(row.id);
    return mine?.before.includes(row.etag) ? mine.row : row;
  }, []);
  const keep = useCallback((changes: readonly ItemChange[], rows: readonly Row[]) => {
    const from = new Map(changes.map((change) => [change.id, change.etag]));
    for (const row of rows) {
      const etag = from.get(row.id)!;
      const mine = own.current.get(row.id);
      own.current.set(row.id, { before: [...(mine?.row.etag === etag ? mine.before : []), etag], row });
    }
    // The list can have the write before its answer is here.
    settle();
  }, [settle]);
  // A refused item is not as we left it: the list's row counts again.
  const forget = useCallback((error: unknown) => {
    if (error instanceof BatchError) for (const { id } of error.failures) own.current.delete(id);
  }, []);

  const write = useCallback(async (build: Build, rows: readonly Row[], created?: Created, said?: Said) => {
    last.current = { build, created, said };
    for (const row of rows) titles.current.set(row.id, row.title);
    const before = rows.map(newest);
    const changes = build(before, created);
    const was = withLinks(before, linkIndex([...liveStore.getSnapshot().rows.values()].map(newest)));
    const rowOf = new Map(was.map((row) => [row.id, row]));
    if (changes.length === 0) return setOutcome({ kind: 'done', count: 0, created });
    // The rows are what the patches made of the written rows, with the etags the server named: its own rows do not show a link it
    // removed from the file of another item yet.
    const remember = (etags: readonly { id: string; etag: string }[]) => {
      const patches = new Map(changes.map((change) => [change.id, change.patch]));
      const after = etags.flatMap(({ id, etag }) => {
        const row = rowOf.get(id);
        const patch = patches.get(id);
        return row && patch ? [afterPatch(row, patch, etag)] : [];
      });
      const undo = inverseChanges(was, after);
      setUndoable(undo.length > 0 ? { changes: undo, created } : null);
      if (undo.length > 0) endUndoMessage();
      return after;
    };
    try {
      const wrote = await mutator.updateItems(changes);
      keep(changes, wrote);
      remember(wrote);
      const archived = changes.find((change) => change.patch.archived === true)?.id;
      setOutcome({ kind: 'done', count: wrote.length, said: said?.(wrote.length, changes.map((change) => rowOf.get(change.id)!)), created, archived });
    } catch (error) {
      forget(error);
      if (error instanceof BatchError && error.written.length > 0) keep(changes, remember(error.written));
      setOutcome({ ...outcomeOf(error), created });
    }
  }, [newest, keep, forget]);

  /** Runs the action; with `create` the item is made first, once (also for "Apply again"), and `build` gets it. */
  const run = useCallback(
    async (build: Build, create?: Create, said?: Said) => {
      // The action is on what is checked now, not on what will be checked once the new item is there.
      let picked = latest.current;
      dropSecondClick();
      setBusy(true);
      setOutcome(null);
      try {
        let created: Created | undefined;
        if (create) {
          try {
            created = await create();
          } catch (error) {
            return setOutcome(outcomeOf(error));
          }
          // The same items as they are now: one deleted meanwhile is left out.
          const now = liveStore.getSnapshot().rows;
          picked = picked.flatMap((row) => now.get(row.id) ?? []);
        }
        await write(build, picked, created, said);
      } finally {
        setBusy(false);
      }
    },
    [write]
  );

  const again = useCallback(async () => {
    if (!last.current) return;
    setBusy(true);
    setOutcome(null);
    try {
      await write(last.current.build, latest.current, last.current.created, last.current.said);
    } finally {
      setBusy(false);
    }
  }, [write]);
  const dismiss = useCallback(() => setOutcome(null), []);

  /** One `updateItems` with the etags the change returned: the server refuses it, and writes nothing, when an item changed since. */
  const undo = useCallback(async () => {
    if (!undoable) return;
    const { changes, created } = undoable;
    setBusy(true);
    setOutcome(null);
    try {
      const wrote = await mutator.updateItems(changes);
      keep(changes, wrote);
      setOutcome({ kind: 'undone', count: wrote.length, created });
      setUndoable(null);
    } catch (error) {
      forget(error);
      // A refusal or a stop ends the undo for good: the items are not as the change left them. A lost connection may be tried again.
      if (error instanceof BatchError) setUndoable(null);
      const failed = undoOutcome(error);
      // A refused Undo of an Archive: where the items are is said only when none is in the list and the server confirms the named ones.
      if (failed.kind === 'undo-refused' && changes.every((change) => change.patch.archived === false)) {
        const rows = liveStore.getSnapshot().rows;
        const { data } = await client.query(ArchivedIdsDocument, {}, { requestPolicy: 'network-only' }).toPromise();
        const all = new Set(data?.all);
        const live = new Set(data?.live);
        if (data && failed.failures.every(({ id }) => all.has(id) && !live.has(id)) && !changes.some((change) => rows.has(change.id)))
          failed.still = changes.length === 1 ? 'It is still archived.' : 'They are still archived.';
      }
      setOutcome({ ...failed, created });
    } finally {
      setBusy(false);
    }
  }, [undoable, keep, forget]);
  return { busy, outcome, run, again, dismiss, undo: undoable ? undo : null, titleOf };
}
