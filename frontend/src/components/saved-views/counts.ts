// The number of items each view finds, live: one subscription for all views, from the first list of views drawn on. The server sends
// the numbers again only when a change alters one of them.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { stringifyDocument } from 'urql';
import { toItemFilter } from '@/components/find/item-filter';
import type { ItemFilter } from '@/graphql/generated';
import { ItemCountsChangedDocument } from '@/graphql/views/generated';
import { wsClient } from '@/lib/client';
import { createIdSetStore, unarchived } from '@/lib/query-ids';
import { withoutGone, type SavedView } from '@/lib/saved-views';
import { searchToView } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

/** The last number of each filter: it stands while a changed set of views is asked for again, and while the connection is away. */
const known = new Map<string, number | null>();

// The store of the ID sets fits: one subscription for the newest filters, tried again when the socket drops it.
const counts = createIdSetStore<ItemFilter[], number | null>((filters, sink) =>
  wsClient.subscribe<{ itemIdsChanged: (number | null)[] }>(
    { query: stringifyDocument(ItemCountsChangedDocument), variables: { filters: filters.map(unarchived) } },
    {
      ...sink,
      next: (result) => {
        result.data?.itemIdsChanged.forEach((number, i) => known.set(JSON.stringify(filters[i]), number));
        sink.next(result);
      }
    }
  )
);
/**
 * For each view the number of items its saved search and filters find: `undefined` for a view without any (it shows no number),
 * `null` while the number is not known.
 */
export function useViewCounts(views: readonly SavedView[] | null): (number | null | undefined)[] {
  const workflow = useWorkflow();
  useSyncExternalStore(counts.subscribe, counts.getState);
  // A status, type or priority the project no longer has is left out, as when the view is opened; so it waits for the workflow.
  const filters = useMemo(
    () =>
      views?.map((view) => {
        const state = searchToView({ view: view.query });
        return toItemFilter(workflow.ready ? withoutGone(state, workflow) : state);
      }) ?? [],
    [views, workflow]
  );
  const asked = workflow.ready ? filters.filter((filter) => filter !== undefined) : [];
  const key = JSON.stringify(asked);
  useEffect(() => counts.setFilter(asked.length ? asked : undefined), [key]);
  return filters.map((filter) => (filter ? (known.get(JSON.stringify(filter)) ?? null) : undefined));
}
