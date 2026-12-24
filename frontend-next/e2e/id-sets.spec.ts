import { createClient } from 'graphql-ws';
import { stringifyDocument } from 'urql';
import { ItemIdsChangedDocument } from '../src/graphql/generated';
import { createIdSetStore } from '../src/lib/query-ids';
import { test, expect } from './fixtures';

// The ID-set store against the real server, over the real graphql-ws protocol, with no page: what the search box
// depends on (first set, live set, error frame for a filter the server rejects) as the server really sends it. It rejects an
// unknown root ID; no search text.
test('the ID set follows the server: first set, live change, and the error of a refused filter', async ({ lif }) => {
  const ws = createClient({
    url: `${lif.baseURL.replace(/^http/, 'ws')}/api/graphql`,
    webSocketImpl: WebSocket,
    retryAttempts: 0
  });
  const store = createIdSetStore((filter, sink) =>
    ws.subscribe({ query: stringifyDocument(ItemIdsChangedDocument), variables: { filter } }, sink)
  );
  try {
    const first = await lif.create('Needle one');
    await lif.create('Hay');

    store.setFilter({ search: 'needle' });
    await expect.poll(() => store.getState().ids).toEqual([first]);

    const second = await lif.create('Another needle');
    await expect.poll(() => new Set(store.getState().ids)).toEqual(new Set([first, second]));
    expect(store.getState()).toMatchObject({ error: undefined, pending: false });

    const good = store.getState().ids;
    store.setFilter({ search: 'needle', descendantsOf: 'lif-nothing' });
    await expect.poll(() => store.getState().error).toBeTruthy();
    console.log('server error text:', store.getState().error);
    expect(store.getState()).toMatchObject({ ids: good, pending: false });

    store.setFilter({ search: 'hay' });
    await expect.poll(() => store.getState()).toMatchObject({ error: undefined, pending: false });
    expect(store.getState().ids).toHaveLength(1);
  } finally {
    store.stop();
    await ws.dispose();
  }
});
