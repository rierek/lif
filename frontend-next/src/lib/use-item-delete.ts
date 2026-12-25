import { useCallback, useEffect, useState } from 'react';
import { ItemDeleteInfoDocument, type ItemDeleteInfoQuery } from '@/graphql/writes/generated';
import { client } from '@/lib/client';
import { ConflictError, PartialWriteError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';

/** What a delete of the item changes: the item with its etag, the items that link to it and its attachments. */
export type DeleteInfo = NonNullable<ItemDeleteInfoQuery['item']>;

async function loadInfo(id: string): Promise<DeleteInfo> {
  // Never cached: the etag must be the one of the file now, and the links may have changed.
  const result = await client.query(ItemDeleteInfoDocument, { id }, { requestPolicy: 'network-only' }).toPromise();
  if (result.error) throw new Error(result.error.graphQLErrors[0]?.message ?? result.error.message);
  if (!result.data?.item) throw new Error('The item is not there any more.');
  return result.data.item;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface ItemDelete {
  /** What the delete changes; `null` until the server has answered. */
  info: DeleteInfo | null;
  /** The message of the last failure that is not a conflict. */
  error: string | null;
  /** The file changed since `info` was read: the question is asked again and the dialog says so. */
  conflict: boolean;
  /** The delete is on its way. */
  busy: boolean;
  /** Moves the item into the trash with the etag of `info`; `onDeleted` runs after the server has done it. */
  confirm: () => Promise<void>;
}

/**
 * The delete of one item. It asks the server once for what the delete changes (links, attachments) and for the etag, and sends
 * `deleteItem` with that etag. A conflict keeps the state, says so and asks the server again.
 */
export function useItemDelete(id: string, onDeleted: (item: { id: string; title: string; failed?: string }) => void): ItemDelete {
  const [info, setInfo] = useState<DeleteInfo | null>(null);
  const [asked, setAsked] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    loadInfo(id).then(
      (loaded) => current && setInfo(loaded),
      (failure: unknown) => current && setError(messageOf(failure))
    );
    return () => {
      current = false;
    };
  }, [id, asked]);

  const confirm = useCallback(async () => {
    if (!info || busy) return;
    setBusy(true);
    setConflict(false);
    setError(null);
    let failed: string | undefined;
    try {
      await mutator.deleteItem(id, info.etag);
    } catch (failure) {
      // The item is in the trash all the same: a delete that went through, with something to tell.
      if (failure instanceof PartialWriteError) failed = failure.message;
      else {
        if (failure instanceof ConflictError) {
          setConflict(true);
          setInfo(null);
          setAsked((n) => n + 1);
        } else {
          setError(messageOf(failure));
        }
        setBusy(false);
        return;
      }
    }
    onDeleted({ id, title: info.title, failed });
  }, [id, info, busy, onDeleted]);

  return { info, error, conflict, busy, confirm };
}
