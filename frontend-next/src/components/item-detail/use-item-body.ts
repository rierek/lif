import { useCallback, useEffect, useRef, useState } from 'react';
import { useClient, type CombinedError } from 'urql';
import { ItemBodyDocument, type ItemBodyQuery } from '@/graphql/writes/generated';

/**
 * The body and the other single-item fields of one item: a query at mount, `refetch` asks again. The data of the last answer
 * stays while the next one is on the way. Not urql's `useQuery`: that hook ships in the first load next to `Provider`, which
 * the entry needs; this one needs only the client of the context.
 */
export function useItemBody(id: string) {
  const client = useClient();
  const [state, setState] = useState<{ data?: ItemBodyQuery; error?: CombinedError }>({});
  const latest = useRef(0);
  const refetch = useCallback(() => {
    const mine = ++latest.current;
    void client
      .query(ItemBodyDocument, { id }, { requestPolicy: 'network-only' })
      .toPromise()
      .then(({ data, error }) => {
        if (mine === latest.current) setState((s) => ({ data: data !== undefined || error ? data : s.data, error }));
      });
  }, [client, id]);
  useEffect(() => {
    refetch();
    return () => void latest.current++; // an answer after unmount or for another id is dropped
  }, [refetch]);
  return [state, refetch] as const;
}
