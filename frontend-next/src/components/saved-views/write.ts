// Writing the views: one whole set against the version read, one write after the other. It loads with the first change.
import type { SavedView } from '@/lib/saved-views';
import { currentSet, holdLoads, loadViews, publishSet, type ViewsSet } from './store';

/** What a change makes of the set of views: the new list and home page. */
export type Change = (set: ViewsSet) => { views: readonly SavedView[]; home: string | null };

/** The set the server holds as far as the writes under way know it; the shown set may be ahead of it. */
let base: ViewsSet;
let pending = 0;
/** Counts the writes that failed: what was queued behind one builds on a set the server does not hold. */
let failed = 0;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Applies `change` and writes the result. `atOnce` shows it before the server answers; a refusal takes it back. A conflict reloads the
 * views before it is thrown.
 */
export function writeViews(change: Change, atOnce = false): Promise<void> {
  const shown = currentSet();
  if (!shown) return Promise.reject(new Error('The views are not loaded.'));
  // The first write of a row takes the version with the list it changes, before anything is waited for: a reload that answers
  // meanwhile must not pair this list with its newer version, or the server would take it and lose what the reload brought.
  if (pending++ === 0) base = shown;
  holdLoads();
  if (atOnce) publishSet({ ...shown, ...change(shown) });
  const epoch = failed;
  const written = queue.then(async () => {
    // Not a static import: a list that only differs brings this module, and the write part must wait for a write.
    const { mutator } = await import('@/lib/mutator');
    if (epoch !== failed) throw new Error('An earlier change was not saved.');
    const next = change(base);
    base = await mutator.setViews(base.version, [...next.views], next.home);
  });
  queue = written.catch(() => {});
  return written.then(
    () => {
      holdLoads();
      if (--pending === 0) publishSet(base);
    },
    async (error: Error) => {
      failed++;
      pending--;
      publishSet(base);
      // By name: the class lives with the item writes, which this module must not pull in.
      if (error.name === 'ConflictError') await loadViews(true);
      throw error;
    }
  );
}

/** What a refused write says, under a box or a title. */
export const refusal = (error: unknown) =>
  (error as Error).name === 'ConflictError'
    ? 'The views changed elsewhere and were loaded again. Save once more to keep your change.'
    : `Could not save the view: ${(error as Error).message}`;

/** Why saving and managing are off, by the state of the connection. */
export const OFF = { stale: 'Changes are paused until the connection is back.', 'read-only': 'The server refuses changes.', live: null } as const;
