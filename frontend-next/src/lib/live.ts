import { stringifyDocument } from 'urql';
import { connection, wsClient } from '@/lib/client';
import { keepSubscribed } from '@/lib/connection';
import { liveStore, type LiveStore } from '@/lib/live-store';
import { ChangeType, ItemChangedDocument, type ItemChangedSubscription } from '@/graphql/generated';

/** Opens the `itemChanged` subscription and keeps it open across closes, errors and restarts. Returns the stop. */
export function startLiveStore(store: LiveStore = liveStore): () => void {
  const payload = { query: stringifyDocument(ItemChangedDocument) };
  return keepSubscribed<ItemChangedSubscription>(
    connection,
    (sink) => wsClient.subscribe<ItemChangedSubscription>(payload, sink),
    (data) => store.push(data.itemChanged),
    (data) => data.itemChanged.type === ChangeType.InitialSnapshot
  );
}
