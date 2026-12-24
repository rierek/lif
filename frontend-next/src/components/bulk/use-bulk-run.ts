import { useCallback, useEffect, useRef, useState } from 'react';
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
export type Said = (count: number) => string | undefined;

/** What takes the last bulk change back: the changes that set the written rows to their state before, and the parent the change created. */
interface Undoable {
  changes: ItemChange[];
  created?: Created;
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

  const write = useCallback(async (build: Build, before: readonly Row[], created?: Created, said?: Said) => {
    last.current = { build, created, said };
    const changes = build(before, created);
    const was = withLinks(before, linkIndex(liveStore.getSnapshot().rows.values()));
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
    };
    try {
      const wrote = await mutator.updateItems(changes);
      remember(wrote);
      setOutcome({ kind: 'done', count: wrote.length, said: said?.(wrote.length), created });
    } catch (error) {
      if (error instanceof BatchError && error.written.length > 0) remember(error.written);
      setOutcome({ ...outcomeOf(error), created });
    }
  }, []);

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
      setOutcome({ kind: 'undone', count: (await mutator.updateItems(changes)).length, created });
      setUndoable(null);
    } catch (error) {
      // A refusal or a stop ends the undo for good: the items are not as the change left them. A lost connection may be tried again.
      if (error instanceof BatchError) setUndoable(null);
      setOutcome({ ...undoOutcome(error), created });
    } finally {
      setBusy(false);
    }
  }, [undoable]);
  return { busy, outcome, run, again, dismiss, undo: undoable ? undo : null };
}
