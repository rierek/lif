import { ItemIdsDocument, type ItemFilter } from '@/graphql/writes/generated';
import { client } from '@/lib/client';
import { unarchived } from '@/lib/query-ids';

/** The IDs of the items a filter selects, in the server's order: one query, no subscription. */
export type FetchIds = (filter: ItemFilter, signal?: AbortSignal) => Promise<readonly string[]>;

/** The server refused the filter (an unknown ID, a search text it cannot read); any other error is that no answer came. */
export class FilterRefused extends Error {}

/** Asks the server once, without the archived items, which no list holds. A filter it refuses (an unknown ID, a search text it cannot read) throws its message. */
export const fetchItemIds: FetchIds = (filter, signal) => fetchEveryItemId(unarchived(filter), signal);

/** `fetchItemIds` with the archived items in the answer: for a search that can lead to one. */
export const fetchEveryItemId: FetchIds = async (filter, signal) => {
  const query = client.query(ItemIdsDocument, { filter }, { requestPolicy: 'network-only' });
  // urql puts its own signal on the fetch: only ending the subscription stops the request.
  const { data, error } = await new Promise<Awaited<ReturnType<typeof query.toPromise>>>((resolve, reject) => {
    signal?.throwIfAborted();
    const request = query.subscribe((answer) => {
      if (answer.stale || answer.hasNext) return;
      resolve(answer);
      queueMicrotask(() => request.unsubscribe());
    });
    signal?.addEventListener('abort', () => (request.unsubscribe(), reject(signal.reason)), { once: true });
  });
  if (error?.graphQLErrors[0]) throw new FilterRefused(error.graphQLErrors[0].message);
  if (error) throw new Error(error.message);
  return data?.itemIds ?? [];
};
