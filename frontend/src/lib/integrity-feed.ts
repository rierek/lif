// The one subscription to the integrity report, for the count and the page alike. It comes with the chunk that follows the first
// paint (`components/saved-views`) and stays open.
import { stringifyDocument } from 'urql';
import { IntegrityChangedDocument, IntegrityDocument, type IntegrityChangedSubscription } from '@/graphql/views/generated';
import { client, wsClient } from '@/lib/client';
import { ASIDE, keepSubscribed } from '@/lib/connection';
import { setIntegrity } from '@/lib/integrity-store';

export function startIntegrityFeed(): () => void {
  const payload = { query: stringifyDocument(IntegrityChangedDocument) };
  return keepSubscribed<IntegrityChangedSubscription>(
    // Its end never pauses the writes; the last report stays meanwhile.
    ASIDE,
    (sink) =>
      wsClient.subscribe<IntegrityChangedSubscription>(payload, {
        ...sink,
        next: (result) => {
          if (result.errors) setIntegrity({ error: result.errors[0]!.message });
          sink.next(result);
        }
      }),
    (data) => setIntegrity({ report: data.integrityChanged }),
    () => true
  );
}

/** "Check again": the query once; its answer is the newest report. */
export async function checkIntegrity(): Promise<void> {
  const { data, error } = await client.query(IntegrityDocument, {}, { requestPolicy: 'network-only' }).toPromise();
  if (data) setIntegrity({ report: data.integrity });
  else setIntegrity({ error: error?.graphQLErrors[0]?.message ?? 'The server did not answer.' });
}
