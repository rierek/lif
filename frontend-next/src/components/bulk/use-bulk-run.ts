import { useCallback, useEffect, useRef, useState } from 'react';
import type { Row } from '@/lib/live-store';
import { mutator } from '@/lib/client';
import type { ItemChange } from '@/lib/mutate';
import { outcomeOf, type BulkOutcome } from './bulk-model';

/** Builds the changes of one action from the checked rows as they are when it runs; "Apply again" builds them anew. */
export type Build = (rows: readonly Row[]) => ItemChange[];

/**
 * Runs bulk writes of the checked `rows`: one `updateItems` at a time, then the outcome to show. The rows stay checked.
 * `again` repeats the last action on the current rows.
 */
export function useBulkRun(rows: readonly Row[]) {
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);
  const last = useRef<Build | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);

  const run = useCallback(async (build: Build) => {
    last.current = build;
    const changes = build(latest.current);
    if (changes.length === 0) return setOutcome({ kind: 'done', count: 0 });
    setBusy(true);
    setOutcome(null);
    try {
      setOutcome({ kind: 'done', count: (await mutator.updateItems(changes)).length });
    } catch (error) {
      setOutcome(outcomeOf(error));
    } finally {
      setBusy(false);
    }
  }, []);

  const again = useCallback(() => (last.current ? run(last.current) : undefined), [run]);
  const dismiss = useCallback(() => setOutcome(null), []);
  return { busy, outcome, run, again, dismiss };
}
