import { liveStore } from '@/lib/live-store';

/** How long an item may take to reach the list before what waits for it goes on without it. */
const ARRIVE_MS = 2000;

/** Resolves when the live store holds `id`: after a create or a restore the server answers before the list has the item. */
export function arrived(id: string): Promise<void> {
  return new Promise((resolve) => {
    if (liveStore.getSnapshot().rows.has(id)) return resolve();
    const done = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(done, ARRIVE_MS);
    const stop = liveStore.subscribe(() => liveStore.getSnapshot().rows.has(id) && done());
  });
}
