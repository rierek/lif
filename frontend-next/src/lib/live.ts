import { stringifyDocument } from 'urql';
import { connection, wsClient } from '@/lib/client';
import { keepSubscribed } from '@/lib/connection';
import { liveStore, type LiveStore } from '@/lib/live-store';
import { ChangeType, ItemChangedDocument, type ItemChangedSubscription } from '@/graphql/generated';

/** A feed that says nothing about the connection of the app: its snapshot must not call old main rows live, nor its end pause the writes. */
const ASIDE = { frame: () => {}, lost: () => {} };

/**
 * Opens the `itemChanged` subscription and keeps it open across closes, errors and restarts. Returns the stop. With `onlyArchived` it
 * carries the archived items alone, into a store of their own.
 */
export function startLiveStore(store: LiveStore = liveStore, onlyArchived = false): () => void {
  const payload = { query: stringifyDocument(ItemChangedDocument), variables: { onlyArchived } };
  return keepSubscribed<ItemChangedSubscription>(
    onlyArchived ? ASIDE : connection,
    (sink) => wsClient.subscribe<ItemChangedSubscription>(payload, sink),
    (data) => store.push(data.itemChanged),
    (data) => data.itemChanged.type === ChangeType.InitialSnapshot
  );
}
