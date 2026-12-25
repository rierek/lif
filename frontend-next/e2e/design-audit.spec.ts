import { expect, test } from './app';

const LONG = 'Migration of the whole member archive of the regional associations to the new system';

test('the Parent row: an ancestor opens like any item, the list is narrowed by a named action', async ({ page, app, lif }) => {
  const top = await lif.create(LONG, { type: 'milestone' });
  const epic = await lif.create(`Epic: ${LONG}`, { type: 'epic', parent: top });
  const feature = await lif.create('Feature', { type: 'feature', parent: epic });
  const leaf = await lif.create('Leaf task', { parent: feature });
  await app.goto(`/items?item=${leaf}`);
  const above = page.getByRole('navigation', { name: 'Ancestors' });
  // One line for all of them, each with its whole title as the name.
  const [first, second] = [above.getByRole('link', { name: LONG, exact: true }), above.getByRole('link', { name: `Epic: ${LONG}` })];
  await expect(second).toBeVisible();
  expect((await second.boundingBox())!.y).toBe((await first.boundingBox())!.y);

  await page.getByRole('button', { name: 'Actions for Leaf task' }).last().click();
  await page.getByRole('menuitem', { name: 'Show only items in…' }).click();
  await expect(page.getByRole('menuitem', { name: `“Epic: ${LONG}”` })).toBeVisible();
  await page.getByRole('menuitem', { name: '“Feature”' }).click();
  await expect(page.getByTestId('scope')).toContainText('Feature');

  await second.click();
  await expect(page).toHaveURL(new RegExp(`item=${epic}`));
  await expect(page.getByTestId('scope')).toContainText('Feature');
});

test('the focused group row says its count and fold state', async ({ page, app, lif }) => {
  await lif.create('Alpha');
  await app.goto('/items');
  const row = page.getByRole('row', { name: /^todo, 1 item, expanded$/ });
  await row.focus();
  await page.keyboard.press('h');
  await expect(page.getByRole('row', { name: /^todo, 1 item, collapsed$/ })).toBeFocused();
});

test('a first load names what loads, and a lost server says that the app reconnects', async ({ page, app, lif }) => {
  await lif.create('Alpha');
  let held = true;
  await page.routeWebSocket(/.*/, (ws) => {
    if (held) return;
    ws.connectToServer();
  });
  await app.goto('/items');
  await expect(page.getByRole('status').filter({ hasText: 'Loading items' })).toBeVisible();
  await expect(page.getByTestId('connection')).toHaveText('Connecting…');
  held = false;
  await expect(page.getByTestId('connection')).toHaveText('Live', { timeout: 20_000 });
  await lif.stopServer();
  await expect(page.getByTestId('connection')).toHaveText('Reconnecting…');
});
