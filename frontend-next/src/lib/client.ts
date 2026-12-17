import { Client, fetchExchange, subscriptionExchange } from 'urql';
import { createClient as createWSClient } from 'graphql-ws';
import { createConnection, type Socket } from '@/lib/connection';
import { createMutator } from '@/lib/mutate';
import { apiUrl, wsUrl } from '@/lib/paths';

export const wsClient = createWSClient({
  url: () => wsUrl('api/graphql'),
  retryAttempts: Infinity,
  shouldRetry: () => true,
  // The server pings every 10 s; our own ping keeps the silence watchdog (connection.ts) right if that changes.
  keepAlive: 10_000,
  // Quick first retries, a short cap and jitter: after a server restart the rows are back within seconds
  // (graphql-ws default: 1 s doubling plus 0.3 to 3 s, which can exceed the 5 s a restart may take).
  retryWait: (retries) =>
    new Promise((resolve) => setTimeout(resolve, Math.min(250 * 2 ** retries, 2_000) + Math.random() * 250))
});

function socketOf(ws: typeof wsClient): Socket {
  let raw: WebSocket | undefined;
  ws.on('opened', (socket) => (raw = socket as WebSocket));
  ws.on('closed', () => (raw = undefined));
  return {
    on: (event, listener) => ws.on(event as 'message', listener),
    terminate: () => ws.terminate(),
    ping: () => {
      if (raw?.readyState === WebSocket.OPEN) raw.send('{"type":"ping"}');
    }
  };
}

/** One per page: the state of the live item feed. */
export const connection = createConnection(socketOf(wsClient));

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

/** The item writes of the UI: etag required, 401/403 reported to the connection state. */
export const mutator = createMutator(client, connection);
