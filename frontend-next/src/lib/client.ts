import { Client, fetchExchange, subscriptionExchange } from 'urql';
import { createClient as createWSClient } from 'graphql-ws';
import { apiUrl, wsUrl } from '@/lib/paths';

export const wsClient = createWSClient({
  url: () => wsUrl('api/graphql'),
  retryAttempts: Infinity,
  shouldRetry: () => true
});

export const client = new Client({
  url: apiUrl('api/graphql'),
  exchanges: [
    fetchExchange,
    subscriptionExchange({
      enableAllOperations: false,
      forwardSubscription(request) {
        const input = { ...request, query: request.query || '' };
        return { subscribe: (sink) => ({ unsubscribe: wsClient.subscribe(input, sink) }) };
      }
    })
  ]
});
