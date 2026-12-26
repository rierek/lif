import { useEffect, useState } from 'react';
import { ItemStateDocument, type ItemStateQuery } from '@/graphql/writes/generated';
import { client } from '@/lib/client';

type State = NonNullable<ItemStateQuery['item']>;

/**
 * What the item `id` is that the list does not hold, asked once per id (`''` asks nothing): `item` when it lies in the archive, else
 * `line`, the sentence for a target there is nothing to do with.
 */
export function useArchivedTarget(id: string): { item?: State; line: string } {
  const [answer, setAnswer] = useState<{ id: string; item?: State; line: string }>();
  useEffect(() => {
    if (!id) return;
    setAnswer(undefined);
    const { unsubscribe } = client.query(ItemStateDocument, { id }, { requestPolicy: 'network-only' }).subscribe(({ data, error }) => {
      if (error) return setAnswer({ id, line: 'The server did not answer.' });
      const item = data?.item?.archived ? data.item : undefined;
      setAnswer({ id, item, line: 'This item is gone.' });
    });
    return unsubscribe;
  }, [id]);
  return id && answer?.id === id ? answer : { line: id ? 'Loading' : 'This item is gone.' };
}
