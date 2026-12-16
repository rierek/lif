import { test, expect } from './fixtures';

// A server with agent.enabled: false serves items and nothing else. The UI must
// not ask it for the hub, must not wait for worktree data, and must not show
// controls that need it. Runs in both e2e modes: the server is files-only here
// whatever LIF_E2E_FILES_ONLY says.
test.describe('Web UI against a server with the hub off', () => {
  test.use({ lifFilesOnly: true });

  test('opens the item subscription and no hub subscription', async ({ lif, page }) => {
    lif.create('Plain item');
    const subscribed: string[] = [];
    page.on('websocket', (ws) =>
      ws.on('framesent', ({ payload }) => {
        const msg = JSON.parse(String(payload));
        const name = /subscription\s+(\w+)/.exec(msg?.payload?.query ?? '')?.[1];
        if (msg.type === 'subscribe' && name) subscribed.push(name);
      })
    );
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

    await page.goto(lif.baseURL + '/');
    await expect(page.locator('.item-row')).toHaveCount(1);
    // The hub subscriptions would be sent before the first item row renders.
    await page.waitForLoadState('networkidle');

    expect(subscribed).toEqual(['ItemChanged']);
    expect(errors).toEqual([]);
  });

  test('a workspace URL shows the planning view', async ({ lif, page }) => {
    lif.create('Plain item');
    await page.goto(`${lif.baseURL}/workspace/__central__`);
    await expect(page).toHaveURL(`${lif.baseURL}/planning`);
    await expect(page.locator('.item-row')).toHaveCount(1);
  });

  test('shows no workspace, terminal, changes or Start Work control', async ({ lif, page }) => {
    lif.create('Plain item', { status: 'todo' });
    await page.goto(lif.baseURL + '/');
    await page.locator('.item-row').first().click();
    await expect(page.getByRole('button', { name: 'Planning' })).toBeVisible();

    await expect(page.getByText('Workspaces', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create worktree' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start Work' })).toHaveCount(0);
    await expect(page.getByTitle(/terminal$/)).toHaveCount(0);
    await expect(page.getByTitle(/changes$/)).toHaveCount(0);
    await expect(page.getByTitle(/agent$/)).toHaveCount(0);
  });
});
