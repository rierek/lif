import { Kind, parse, type FieldNode, type OperationDefinitionNode } from 'graphql';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

// The server runs files-only: no agent, no terminal, no worktree operations.
test.use({ lifConfigExtra: 'agent:\n  enabled: false\n' });

/** The root fields of every GraphQL operation the page sends: queries over HTTP, subscriptions over the WebSocket. */
function watchOperations(page: Page): string[] {
  const roots: string[] = [];
  const take = (query: string | undefined) => {
    if (!query) return;
    for (const def of parse(query).definitions) {
      if (def.kind !== Kind.OPERATION_DEFINITION) continue;
      for (const s of (def as OperationDefinitionNode).selectionSet.selections) {
        if (s.kind === Kind.FIELD) roots.push(`${def.operation}.${(s as FieldNode).name.value}`);
      }
    }
  };
  page.on('request', (req) => {
    if (!new URL(req.url()).pathname.endsWith('/api/graphql')) return;
    take(req.method() === 'GET' ? new URL(req.url()).searchParams.get('query') ?? undefined : req.postDataJSON()?.query);
  });
  page.on('websocket', (ws) =>
    ws.on('framesent', ({ payload }) => {
      const message = JSON.parse(String(payload));
      if (message.type === 'subscribe') take(message.payload?.query);
    })
  );
  return roots;
}

const WRITE = `mutation($id: ID!, $input: UpdateItemInput!) { updateItem(id: $id, input: $input) { etag title } }`;

async function write(lif: { baseURL: string }, id: string, ifMatch: string, title: string) {
  const res = await fetch(`${lif.baseURL}/api/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: WRITE, variables: { id, input: { title, ifMatch } } })
  });
  return (await res.json()) as { data?: { updateItem: { etag: string } }; errors?: { extensions?: { code?: string } }[] };
}

test.describe('files-only server', () => {
  test('the list and the open item work and send no agent, worktree or terminal operation', async ({ page, lif }) => {
    expect((await lif.graphql<{ agentEnabled: boolean }>('{ agentEnabled }')).agentEnabled).toBe(false);
    const id = await lif.create('Files only');
    const roots = watchOperations(page);

    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('tbody tr', { hasText: 'Files only' })).toBeVisible();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    await page.goto(`${lif.baseURL}/items?item=${id}`);
    await expect(page.getByRole('dialog').getByTestId('status').first()).toHaveAccessibleName('todo');

    expect(roots).toContain('subscription.itemChanged');
    await expect.poll(() => roots).toContain('query.item');
    // The project's workflow (statuses, types, priorities, defaults) and its saved views are read-only item data too.
    const allowed = ['subscription.itemChanged', 'query.item', 'query.items', 'query.statuses', 'query.types', 'query.priorities', 'query.createDefaults', 'query.idPrefixes', 'query.views', 'subscription.itemCountsChanged', 'subscription.integrityChanged'];
    expect(roots.filter((r) => !allowed.includes(r))).toEqual([]);
  });

  test('an item write with its etag reaches the list; a stale etag is a conflict', async ({ page, lif }) => {
    const id = await lif.create('Before write');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('tbody tr', { hasText: 'Before write' })).toBeVisible();

    const { item } = await lif.graphql<{ item: { etag: string } }>(`{ item(id: "${id}") { etag } }`);
    const first = await write(lif, id, item.etag, 'After write');
    expect(first.errors).toBeUndefined();
    await expect(page.locator('tbody tr', { hasText: 'After write' })).toBeVisible();

    const stale = await write(lif, id, item.etag, 'Lost write');
    expect(stale.errors?.[0].extensions?.code).toBe('CONFLICT');
    await expect(page.locator('tbody tr', { hasText: 'After write' })).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: 'Lost write' })).toHaveCount(0);
  });
});
