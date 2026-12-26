import type { Locator } from '@playwright/test';
import { expect, test } from './app';

const LONG = 'Migration of the whole member archive of the regional associations to the new system';

test('the Parent row: an ancestor opens like any item, the list is narrowed by a named action', async ({ page, app, lif, hasTouch }) => {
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

  if (hasTouch) {
    // The drawer covered the list: it closed, the filtered list is seen and has the focus.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="grid"]') !== null)).toBe(true);
    await app.goto(`/items?scope=${feature}&item=${leaf}`);
  }

  // The ring of a focused ancestor is drawn inside the link, where the one-line row does not cut it.
  await above.getByRole('link', { name: `Epic: ${LONG}` }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(above.getByRole('link', { name: LONG, exact: true })).toHaveCSS('outline-offset', '-2px');
  expect((await second.boundingBox())!.height).toBeGreaterThanOrEqual(24);

  await second.click();
  await expect(page).toHaveURL(new RegExp(`item=${epic}`));
  await expect(page.getByTestId('scope')).toContainText('Feature');
});

test('the focused group row says its count and fold state', async ({ page, app, lif }) => {
  await lif.create('Alpha');
  await app.goto('/items');
  const row = page.getByRole('row', { name: /^todo, 1 item, expanded$/ });
  await row.focus();
  await page.keyboard.press('j');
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
  await expect(page.getByText('No connection to lif-serve. Changes are paused until it answers.')).toBeVisible({ timeout: 15_000 });
  await lif.startServer();
  await expect(page.getByText('No connection to lif-serve.')).toHaveCount(0, { timeout: 30_000 });
});

test('a first load without an answer says so at the list', async ({ page, app }) => {
  await page.routeWebSocket(/.*/, () => {});
  await app.goto('/items');
  await expect(page.getByText('No connection to lif-serve. The list appears when it answers.')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('connection')).toHaveAttribute('title', 'Waiting for lif-serve.');
});

test('"Show only items in" closes the expanded drawer', async ({ page, app, lif, hasTouch }) => {
  test.skip(hasTouch, 'a phone has no full view');
  const feature = await lif.create('Feature', { type: 'feature' });
  const leaf = await lif.create('Leaf task', { parent: feature });
  await app.goto(`/items?item=${leaf}`);
  await page.getByRole('button', { name: /^Expand/ }).click();
  await page.getByRole('button', { name: 'Actions for Leaf task' }).last().click();
  await page.getByRole('menuitem', { name: 'Show only items in “Feature”' }).click();
  await expect(page.getByTestId('scope')).toContainText('Feature');
  await expect(page).not.toHaveURL(/item=/);
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="grid"]') !== null)).toBe(true);
});

test('a filter that names a missing item says to clear it', async ({ page, app, lif }) => {
  await lif.create('Alpha');
  await app.goto('/items?scope=nope-zzzz');
  await expect(page.getByTestId('search-error')).toHaveText('The item of this filter is not here any more. Clear the filter.');
  await page.getByRole('button', { name: 'Clear scope' }).click();
  await expect(page.getByTestId('search-error')).toHaveCount(0);
});

test('"Show only items in" from the drawer on Start goes to the list', async ({ page, app, lif }) => {
  const feature = await lif.create('Feature', { type: 'feature' });
  const leaf = await lif.create('Leaf task', { parent: feature });
  await app.goto(`/start?item=${leaf}`);
  await page.getByRole('button', { name: 'Actions for Leaf task' }).last().click();
  await page.getByRole('menuitem', { name: 'Show only items in “Feature”' }).click();
  await expect(page).toHaveURL(/\/items\?/);
  await expect(page.getByTestId('scope')).toContainText('Feature');
});

test('the header fits a narrow phone while there is no connection', async ({ page, app, lif }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await lif.create('Alpha');
  let held = true;
  await page.routeWebSocket(/.*/, (ws) => {
    if (!held) ws.connectToServer();
  });
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await app.goto('/items');
  await expect(page.getByTestId('connection')).toHaveText('Connecting…');
  await fits();
  held = false;
  await expect(page.getByTestId('connection')).toHaveText('Live', { timeout: 20_000 });
  await lif.stopServer();
  await expect(page.getByTestId('connection')).toHaveText('Reconnecting…');
  await fits();
});

test('a title of 120 characters without a space fits the menus of a phone', async ({ page, app, lif }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const word = 'x'.repeat(120);
  const feature = await lif.create(word, { type: 'feature' });
  const leaf = await lif.create('Leaf task', { parent: feature });
  const inside = async (locator: Locator) => {
    await expect(locator).toBeVisible();
    await expect.poll(async () => { const box = (await locator.boundingBox())!; return box.x >= 0 && box.x + box.width <= 390; }).toBe(true);
  };
  // The row menu of the list: the entry that names the item, and the submenu arrow of "Copy".
  await app.goto('/items');
  await app.items.row(word).hover();
  await app.items.rowMenu(word).click();
  await inside(page.getByRole('menu'));
  await inside(page.getByRole('menuitem', { name: `Show only items in “${word.slice(0, 25)}…”` }));
  await inside(page.getByRole('menuitem', { name: 'Copy' }));
  // The drawer menu of a child.
  await app.goto(`/items?item=${leaf}`);
  await page.getByRole('button', { name: 'Actions for Leaf task' }).last().click();
  await inside(page.getByRole('menuitem', { name: `Show only items in “${word.slice(0, 25)}…”` }));
  expect(await page.getByRole('menu').evaluate((menu) => menu.scrollWidth <= menu.clientWidth)).toBe(true);
});

test('Problems says at the page when the server does not answer', async ({ page, app }) => {
  await page.routeWebSocket(/.*/, () => {});
  await app.goto('/problems');
  await expect(page.getByRole('status').filter({ hasText: 'Loading the findings' })).toBeVisible();
  await expect(page.getByText('No connection to lif-serve. The page fills when it answers.')).toBeVisible({ timeout: 15_000 });
});
