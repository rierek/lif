import { liveStore } from '@/lib/live-store';

/** How long an item may take to reach the list before what waits for it goes on without it. */
const ARRIVE_MS = 2000;

/** Resolves when `there` holds of the live store, or after two seconds. */
function settled(there: (rows: ReadonlyMap<string, { etag: string }>) => boolean): Promise<void> {
  const holds = () => there(liveStore.getSnapshot().rows);
  return new Promise((resolve) => {
    if (holds()) return resolve();
    const done = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(done, ARRIVE_MS);
    const stop = liveStore.subscribe(() => holds() && done());
  });
}

/** Resolves when the live store holds `id`: after a create or a restore the server answers before the list has the item. */
export const arrived = (id: string): Promise<void> => settled((rows) => rows.has(id));

/** Resolves when the live store holds none of `ids`: after a move into the archive. */
export const departed = (ids: readonly string[]): Promise<void> => settled((rows) => !ids.some((id) => rows.has(id)));

/** Resolves when the live row of `id` is the version `etag`: after a write the server answers before the list has it. */
export const versioned = (id: string, etag: string): Promise<void> => settled((rows) => rows.get(id)?.etag === etag);
