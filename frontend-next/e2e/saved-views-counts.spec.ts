import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { ItemToolbarPage } from './pages';

// The number beside each view against the real server: one subscription for all views, live, and never about an unsaved change.

const VIEWS = [
  ['one', 'One', 'f.status=in-progress'],
  ['two', 'Two', 'f.status=todo'],
  ['both', 'Both', 'q=Vc'],
  ['map', 'Map', 'view=roadmap'],
  ['none', 'Nothing yet', 'f.status=draft']
] as const;
const writeViews = (lifPath: string) =>
  writeFileSync(join(lifPath, 'views.yml'), `views:\n${VIEWS.map(([id, name, query]) => `  - id: ${id}\n    name: ${name}\n    query: ${JSON.stringify(query)}\n`).join('')}`);

const views = (page: Page) => page.getByRole('navigation', { name: 'Views' });
const link = (page: Page, name: string) => views(page).getByRole('link', { name, exact: true });
/** The number shown at the end of the entry of `name`. */
const number = (page: Page, name: string) => views(page).getByRole('link', { name: new RegExp(`^${name}(,|$)`) }).locator(':scope > span[aria-hidden]');
/** The subscriptions of the numbers the page opens. */
const subscriptions = (page: Page) => {
  const sent: string[] = [];
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      if (String(payload).includes('subscription ItemCountsChanged')) sent.push(String(payload));
    })
  );
  return sent;
};

test.beforeEach(async ({ lif }) => {
  await lif.create('Vc Alpha', { status: 'todo' });
  await lif.create('Vc Beta', { status: 'in-progress' });
  writeViews(lif.lifPath);
});

test.describe('desk', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
  });

  test('a view with a filter shows how many items it finds, one without none; one subscription serves all', async ({ page, app }) => {
    const sent = subscriptions(page);
    await app.goto('/items');
    await expect(link(page, 'One, 1 item')).toBeVisible();
    await expect(link(page, 'Two, 1 item')).toBeVisible();
    await expect(link(page, 'Both, 2 items')).toBeVisible();
    await expect(link(page, 'Nothing yet, 0 items')).toBeVisible();
    await expect(link(page, 'Map')).toBeVisible();
    await expect(number(page, 'Both')).toHaveText('2');
    await expect(number(page, 'Map')).toHaveText('');
    await expect(number(page, 'Nothing yet')).toHaveText('0');
    const zero = await number(page, 'Nothing yet').evaluate((el) => getComputedStyle(el).color);
    expect(zero).not.toBe(await number(page, 'Both').evaluate((el) => getComputedStyle(el).color));
    expect(sent).toHaveLength(1);
  });

  test('the numbers follow the items and stay while the connection is gone; an unsaved change of the open view leaves them', async ({ page, lif, app }) => {
    await app.goto('/items?f.status=todo&saved=two');
    await expect(link(page, 'Two, 1 item')).toBeVisible();
    await (await new ItemToolbarPage(page).openSearch()).fill('nothing of that');
    await expect(page.getByRole('main').getByText('Changed', { exact: true })).toBeVisible();
    await expect(link(page, 'Two, 1 item')).toBeVisible();
    await lif.create('Vc Gamma', { status: 'todo' });
    await expect(link(page, 'Two, 2 items')).toBeVisible();
    await expect(link(page, 'Both, 3 items')).toBeVisible();
    await lif.stopServer();
    await expect(page.getByRole('main').getByText('Changes are paused until the connection is back.')).toBeVisible({ timeout: 15_000 });
    await expect(link(page, 'Two, 2 items')).toBeVisible();
    lif.run(['create', 'Vc Delta', '-s', 'todo', '-t', 'task']);
    await lif.startServer();
    await expect(link(page, 'Two, 3 items')).toBeVisible({ timeout: 15_000 });
  });

  test('the place of a number is there before it comes; the closed sidebar lists the numbers', async ({ page, app }) => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    // The views come; the numbers wait in the socket until then.
    await page.routeWebSocket(/graphql/, (socket) => {
      const server = socket.connectToServer();
      server.onMessage(async (message) => {
        if (String(message).includes('itemIdsChanged') && String(message).includes('[')) await held;
        socket.send(message);
      });
    });
    await app.goto('/items');
    await expect(link(page, 'Both')).toBeVisible();
    const name = views(page).getByText('Nothing yet', { exact: true });
    const before = (await name.boundingBox())!;
    answer();
    await expect(link(page, 'Both, 2 items')).toBeVisible();
    expect(await name.boundingBox()).toEqual(before);
    await page.getByRole('button', { name: 'Collapse navigation' }).click();
    await page.getByRole('button', { name: 'Views' }).click();
    await expect(page.getByRole('dialog', { name: 'Views' }).getByRole('link', { name: 'Both, 2 items', exact: true })).toBeVisible();
  });
});

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('the sheet shows the numbers, asked for with its first press, beside the dots', async ({ page, app }) => {
    const sent = subscriptions(page);
    await app.goto('/items');
    await expect(page.getByRole('row', { name: /Vc Alpha/ })).toBeVisible();
    expect(sent).toHaveLength(0);
    await page.getByRole('main').getByRole('button', { name: 'Views' }).click();
    const sheet = page.getByRole('dialog', { name: 'Views' });
    const both = sheet.getByRole('link', { name: 'Both, 2 items', exact: true });
    await expect(both).toBeVisible();
    const shown = (await both.locator(':scope > span[aria-hidden]').boundingBox())!;
    const dots = (await sheet.getByRole('button', { name: 'Actions for Both' }).boundingBox())!;
    expect(shown.x + shown.width).toBeLessThanOrEqual(dots.x + 2);
    // On touch the number stands also while the menu of its entry is open.
    await sheet.getByRole('button', { name: 'Actions for Both' }).click();
    await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
    await expect(sheet.locator('[data-view=both] a > span[aria-hidden]')).toBeVisible();
    expect(sent).toHaveLength(1);
  });
});
