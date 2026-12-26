import type { ItemFilter } from '@/graphql/generated';
import type { Row } from '@/lib/live-store';

/** Wait after the last keystroke before a search text goes to the server. */
export const SEARCH_DEBOUNCE_MS = 200;

const RETRY_MS = [250, 500, 1_000, 2_000];

/** A filter as the app asks it where it lists rows: its store holds no archived item, so its ID sets and counts leave them out too. */
export const unarchived = (filter: ItemFilter): ItemFilter => ({ ...filter, excludeArchived: true });

/** What a subscription sink gets; a subset of graphql-ws `Sink<ExecutionResult>`. `V`: the item IDs, or the numbers of the views. */
export interface IdsSink<V = string> {
  next(result: { data?: { itemIdsChanged: V[] } | null; errors?: readonly { message: string }[] }): void;
  error(error: unknown): void;
  complete(): void;
}

/** Opens `itemIdsChanged(filter)`, or another list the server keeps current for `F`; returns the stop. */
export type SubscribeIds<F = ItemFilter, V = string> = (filter: F, sink: IdsSink<V>) => () => void;

export interface IdSet<V = string> {
  /** The IDs the server selects, in its order. `undefined`: no filter is on, or nothing has arrived yet. */
  ids: readonly V[] | undefined;
  /** The server's error for the current filter. `ids` then still holds the last good result. */
  error: string | undefined;
  /** A filter is on and the server has not answered it yet. */
  pending: boolean;
}

function sameIds<V>(a: readonly V[] | undefined, b: readonly V[]): boolean {
  return a !== undefined && a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * The ID set of one filter, live. The server answers with the set first and a new one whenever a change alters it
 * (`itemIdsChanged`), so there is no poll and no refetch. A new filter replaces the old subscription but keeps
 * the old IDs until the new answer comes, so the list does not flash empty between keystrokes.
 *
 * - An operation error (a search text the server rejects) is shown in `error`; the last result stays and the
 *   subscription is not retried, since the same text would fail again.
 * - A transport end (closed socket, completed stream) is retried with a short back-off; graphql-ws itself
 *   resubscribes after a retriable close, this covers what it ends.
 */
export function createIdSetStore<F = ItemFilter, V = string>(subscribeIds: SubscribeIds<F, V>) {
  let state: IdSet<V> = { ids: undefined, error: undefined, pending: false };
  let key: string | undefined;
  let asked: F | undefined;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let outstanding = false; // the filter that went out has no answer yet
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};
  const listeners = new Set<() => void>();

  function set(next: Partial<IdSet<V>>): void {
    const merged = { ...state, ...next };
    if (merged.ids === state.ids && merged.error === state.error && merged.pending === state.pending) return;
    state = merged;
    listeners.forEach((fn) => fn());
  }

  function close(): void {
    clearTimeout(retryTimer);
    cancel();
    cancel = () => {};
  }

  function run(filter: F, attempt: number): void {
    let open = true;
    let stop = () => {};
    cancel = () => {
      open = false;
      stop();
    };
    const fail = (message: string) => {
      cancel();
      outstanding = false;
      set({ error: message, pending: debounce !== undefined });
    };
    const retry = () => {
      cancel();
      retryTimer = setTimeout(() => run(filter, attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
    };
    stop = subscribeIds(filter, {
      next(result) {
        if (!open) return;
        if (result.errors?.length) return fail(result.errors[0].message);
        const ids = result.data?.itemIdsChanged;
        if (!ids) return;
        attempt = 0;
        outstanding = false;
        // An answer to the text before is none to the one that waits for the debounce.
        set({ ids: sameIds(state.ids, ids) ? state.ids : ids, error: undefined, pending: debounce !== undefined });
      },
      error(error) {
        if (!open) return;
        // graphql-ws hands over an array of GraphQL errors for an operation error, anything else is the transport.
        if (Array.isArray(error) && error.length > 0) fail(String((error[0] as { message?: unknown }).message));
        else retry();
      },
      complete() {
        if (open) retry();
      }
    });
    // A sink that fired while subscribing has already closed the run; do not leak its stop.
    if (!open) stop();
  }

  function apply(filter: F | undefined, next: string | undefined): void {
    key = next;
    asked = filter;
    close();
    outstanding = filter !== undefined;
    if (!filter) set({ ids: undefined, error: undefined, pending: false });
    else {
      set({ error: undefined, pending: true });
      run(filter, 0);
    }
  }

  return {
    getState: (): IdSet<V> => state,
    /** The filter that went to the server last, as JSON; a filter still waiting out its delay is not it. */
    asked: (): string | undefined => key,
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /**
     * Selects the filter; `undefined` shows everything. The same filter again changes nothing. `delayMs` waits that
     * long for a newer call first (the search box); no filter and `0` apply at once.
     */
    setFilter(filter: F | undefined, delayMs = 0): void {
      clearTimeout(debounce);
      debounce = undefined;
      const next = filter && JSON.stringify(filter);
      if (next === key) return set({ pending: outstanding });
      if (filter && delayMs > 0) {
        // Asked for, not answered: already while the typing pauses.
        set({ pending: true });
        debounce = setTimeout(() => {
          debounce = undefined;
          apply(filter, next);
        }, delayMs);
      } else apply(filter, next);
    },
    /** Asks again for the filter whose answer was an error. */
    retry(): void {
      if (state.error !== undefined) apply(asked, key);
    },
    stop(): void {
      clearTimeout(debounce);
      debounce = undefined;
      key = undefined;
      outstanding = false;
      close();
      set({ ids: undefined, error: undefined, pending: false });
    }
  };
}

export type IdSetStore = ReturnType<typeof createIdSetStore>;

/** The rows of the store the IDs name, in the order of the IDs. An ID the store does not hold yet is skipped. */
export function narrow(rows: ReadonlyMap<string, Row>, ids: readonly string[]): Row[] {
  const out: Row[] = [];
  for (const id of ids) {
    const row = rows.get(id);
    if (row) out.push(row);
  }
  return out;
}
