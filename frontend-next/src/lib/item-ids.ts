import { ItemIdsDocument, type ItemFilter } from '@/graphql/writes/generated';
import { client } from '@/lib/client';

/** The IDs of the items a filter selects, in the server's order: one query, no subscription. */
export type FetchIds = (filter: ItemFilter, signal?: AbortSignal) => Promise<readonly string[]>;

/** Asks the server once. A filter it refuses (an unknown ID, a search text it cannot read) throws its message. */
export const fetchItemIds: FetchIds = async (filter, signal) => {
  const { data, error } = await client.query(ItemIdsDocument, { filter }, { requestPolicy: 'network-only', fetchOptions: { signal } }).toPromise();
  if (error) throw new Error(error.graphQLErrors[0]?.message ?? error.message);
  return data?.itemIds ?? [];
};
