import { useCallback, useEffect, useRef, useState } from 'react';
import type { Row } from '@/lib/live-store';
import { mutator } from '@/lib/client';
import type { ItemChange } from '@/lib/mutate';
import { outcomeOf, type BulkOutcome, type Created } from './bulk-model';

/** Builds the changes of one action from the checked rows as they are when it runs; "Apply again" builds them anew. `created` is the item the action made first. */
export type Build = (rows: readonly Row[], created?: Created) => ItemChange[];

/** Makes the item an action needs before it writes the rows; it throws the server's refusal. */
export type Create = () => Promise<Created>;

/**
 * Runs bulk writes of the checked `rows`: one `updateItems` at a time, then the outcome to show. The rows stay checked.
 * `again` repeats the last action on the current rows.
 */
export function useBulkRun(rows: readonly Row[]) {
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);
  const last = useRef<{ build: Build; created?: Created } | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);

  const write = useCallback(async (build: Build, created?: Created) => {
    last.current = { build, created };
    const changes = build(latest.current, created);
    if (changes.length === 0) return setOutcome({ kind: 'done', count: 0, created });
    try {
      setOutcome({ kind: 'done', count: (await mutator.updateItems(changes)).length, created });
    } catch (error) {
      setOutcome({ ...outcomeOf(error), created });
    }
  }, []);

  /** Runs the action; with `create` the item is made first, once (also for "Apply again"), and `build` gets it. */
  const run = useCallback(
    async (build: Build, create?: Create) => {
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
        }
        await write(build, created);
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
      await write(last.current.build, last.current.created);
    } finally {
      setBusy(false);
    }
  }, [write]);
  const dismiss = useCallback(() => setOutcome(null), []);
  return { busy, outcome, run, again, dismiss };
}
