import { Client, fetchExchange } from 'urql';
import { describe, expect, it, vi } from 'vitest';
import { createItemBodyLoader, type ItemBody } from './use-item-body';

/** A real client with the production exchange and a `fetch` the test answers by hand, in any order. */
function setup() {
  const requests: { resolve: (body: object) => void }[] = [];
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) =>
        requests.push({ resolve: (body) => resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })) })
      )
  );
  const client = new Client({ url: 'http://lif.test/graphql', exchanges: [fetchExchange], fetch });
  const results: ItemBody[] = [];
  const loader = createItemBodyLoader(client, 'x-1', (body) => results.push(body));
  const answer = (n: number, title: string) => requests[n]!.resolve({ data: { item: { id: 'x-1', title } } });
  const fail = (n: number) => requests[n]!.resolve({ errors: [{ message: 'boom' }] });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return { fetch, loader, results, answer, fail, tick };
}

describe('item body loader', () => {
  it('a refetch while one is pending sends a second request and its answer wins', async () => {
    const t = setup();
    t.loader.refetch();
    await t.tick();
    t.loader.refetch(); // the first request is still pending
    await t.tick();
    expect(t.fetch).toHaveBeenCalledTimes(2);
    t.answer(1, 'new');
    await t.tick();
    t.answer(0, 'old'); // the older request answers late
    await t.tick();
    expect(t.results.map((r) => (r.data?.item as { title: string }).title)).toEqual(['new']);
    t.loader.dispose();
  });

  it('drops an answer that arrives after dispose', async () => {
    const t = setup();
    t.loader.refetch();
    await t.tick();
    t.loader.dispose();
    t.answer(0, 'late');
    await t.tick();
    expect(t.results).toEqual([]);
  });

  it('an error replaces the data', async () => {
    const t = setup();
    t.loader.refetch();
    await t.tick();
    t.answer(0, 'one');
    await t.tick();
    t.loader.refetch();
    await t.tick();
    t.fail(1);
    await t.tick();
    expect(t.results.at(-1)?.data).toBeUndefined();
    expect(t.results.at(-1)?.error?.message).toContain('boom');
    t.loader.dispose();
  });
});
