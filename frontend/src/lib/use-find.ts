import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { stringifyDocument } from 'urql';
import { ItemIdsChangedDocument, type ItemFilter } from '@/graphql/generated';
import { wsClient } from '@/lib/client';
import { createIdSetStore, narrow, SEARCH_DEBOUNCE_MS, unarchived } from '@/lib/query-ids';
import type { Row } from '@/lib/live-store';
import { useSnapshot } from '@/lib/use-items';

// One items view per page, so one ID set.
const idSets = createIdSetStore((filter, sink) => wsClient.subscribe({ query: stringifyDocument(ItemIdsChangedDocument), variables: { filter } }, sink));

export interface Found {
  /** The rows to show: the live rows the server's ID set names, in its order; all rows while no filter is on. */
  rows: readonly Row[];
  /** That ID set, which also names items the store does not hold (archived ones); none while no filter is on or answered. */
  ids: readonly string[] | undefined;
  /** The server's error for the current filter; `rows` is the last good result. */
  error: string | undefined;
  /** A filter is on and the server has not answered yet. */
  pending: boolean;
  /** Asks again after `error`. */
  retry: () => void;
}

/** Whether the server has not answered the filter of the page yet. */
export const useFindPending = () => useSyncExternalStore(idSets.subscribe, () => idSets.getState().pending);

/**
 * Narrows the live rows to what the server finds for `filter`. A changed search text waits for the debounce;
 * a changed facet goes out at once. Pass `undefined` for no filter at all. Archived items are left out, as the rows of the store
 * hold none; `archived` keeps them in the ID set, for a view that shows them (the Waves board).
 */
export function useFound(filter: ItemFilter | undefined, archived = false): Found {
  const { rows: all } = useSnapshot();
  const { ids, error, pending: unanswered } = useSyncExternalStore(idSets.subscribe, idSets.getState);
  // The key is the filter as asked, so a change of the view alone asks again.
  const asked = filter && (archived ? filter : unarchived(filter));
  const key = asked && JSON.stringify(asked);
  // A typed text that still waits out the debounce is not answered either.
  const delayed = useSyncExternalStore(idSets.subscribe, () => idSets.asked() !== key);
  const search = useRef<string | undefined>(undefined);
  const started = useRef(false);
  // A layout effect: `pending` is set before the old set is painted under a new filter.
  useLayoutEffect(() => {
    const next = key ? (JSON.parse(key) as ItemFilter) : undefined;
    // The first filter (a `q` in the opening URL) goes out at once; only typing waits.
    idSets.setFilter(next, started.current && next?.search !== search.current ? SEARCH_DEBOUNCE_MS : 0);
    started.current = true;
    search.current = next?.search ?? undefined;
  }, [key]);
  useEffect(() => () => idSets.stop(), []);
  const rows = useMemo(() => (ids ? narrow(all, ids) : [...all.values()]), [all, ids]);
  return { rows, ids, error, pending: unanswered || delayed, retry: idSets.retry };
}
