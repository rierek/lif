import { useCallback, useEffect, useRef, useState } from 'react';
import { useClient, type Client, type CombinedError } from 'urql';
import { ItemBodyDocument, type ItemBodyQuery } from '@/graphql/writes/generated';

export type ItemBody = { data?: ItemBodyQuery; error?: CombinedError };

/**
 * One item's body query as a plain function. `refetch` stops the query in flight (the client would otherwise hand a second query with the
 * same key the older answer) and sends a new one; `dispose` stops it for good, so no answer arrives after it. `onResult` gets the data of
 * the last answer until the next one brings data or an error; an error clears the data.
 */
export function createItemBodyLoader(client: Pick<Client, 'query'>, id: string, onResult: (body: ItemBody) => void) {
  let current: ItemBody = {};
  let running: { unsubscribe(): void } | undefined;
  const stop = () => running?.unsubscribe();
  return {
    refetch(): void {
      stop();
      running = client.query(ItemBodyDocument, { id }, { requestPolicy: 'network-only' }).subscribe(({ data, error }) => {
        current = { data: data !== undefined || error ? data : current.data, error };
        onResult(current);
      });
    },
    dispose: stop
  };
}

/**
 * The body and the other single-item fields of one item: a query at mount (or once `enabled`), `refetch` asks again. Not urql's `useQuery`: that hook ships
 * in the first load next to `Provider`, which the entry needs; this one needs only the client of the context.
 */
export function useItemBody(id: string, enabled = true) {
  const client = useClient();
  const [body, setBody] = useState<ItemBody>({});
  const loader = useRef<ReturnType<typeof createItemBodyLoader>>(undefined);
  useEffect(() => {
    if (!enabled) return;
    setBody({}); // no values of an earlier opening
    loader.current = createItemBodyLoader(client, id, setBody);
    loader.current.refetch();
    return () => loader.current?.dispose();
  }, [client, id, enabled]);
  const refetch = useCallback(() => loader.current?.refetch(), []);
  return [body, refetch] as const;
}
