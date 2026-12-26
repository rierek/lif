import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The drawer while the server is away (beans-pxpk): a notice in its place with a way on, and it loads by itself on the return.

/** The request for the drawer's code fails as with a server that is down, until the route is taken off. */
const cut = (page: Page) => page.route((url) => url.pathname.includes('/assets/item-details-'), (route) => route.abort('connectionrefused'));

/** The drawer's notice: the one with "Close". Another part of the page may say the same without it. */
const lost = (page: Page) => page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Close' }) });

test.describe('the drawer while the server is away', () => {
  test.beforeEach(async ({ lif }) => {
    await lif.create('Offline Alpha', { status: 'todo' });
  });

  test('without its code it names the item in its place, offers Reload only after a failed "Try again", which stays on the page, and closes by Escape', async ({ page, app, lif }) => {
    await cut(page);
    await app.goto('/items');
    await expect(app.items.row('Offline Alpha')).toBeVisible();
    await lif.stopServer();
    await app.items.row('Offline Alpha').click();
    const notice = lost(page);
    await expect(notice).toContainText('“Offline Alpha” could not be opened. The server does not answer.');
    await expect(notice.getByRole('button')).toHaveText(['Try again', 'Close']);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await notice.getByRole('button', { name: 'Reload' }).click();
    await expect(notice).toContainText('The server does not answer.');
    await expect(page).toHaveURL(/item=/);
    await page.keyboard.press('Escape');
    await expect(notice).toHaveCount(0);
    await expect(page).not.toHaveURL(/item=/);
    await expect(app.items.row('Offline Alpha')).toBeVisible();
    await lif.startServer();
  });

  test('as a sheet it takes the focus, keeps it while it tries, and the page under it leaves the tab order', async ({ page, app, lif }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await cut(page);
    await app.goto('/items');
    await expect(app.items.row('Offline Alpha')).toBeVisible();
    await lif.stopServer();
    await app.items.row('Offline Alpha').click();
    const retry = lost(page).getByRole('button', { name: 'Try again' });
    await expect(retry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(lost(page).getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(retry).toBeFocused();
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.getElementById('root')!.contains(document.activeElement))).toBe(false);
    }
    await retry.focus();
    await page.keyboard.press('Escape');
    await expect(lost(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('tr')?.textContent)).toContain('Offline Alpha');
    await lif.startServer();
  });

  test('it loads by itself once the connection is live again', async ({ page, app, lif }) => {
    await cut(page);
    await app.goto('/items');
    await expect(app.items.row('Offline Alpha')).toBeVisible();
    await lif.stopServer();
    await app.items.row('Offline Alpha').click();
    await expect(lost(page).getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.unrouteAll();
    await lif.startServer();
    await expect(app.items.drawerTitle('Offline Alpha')).toBeVisible({ timeout: 20_000 });
  });

  test('an item that could not be loaded offers "Try again" and loads by itself on the return', async ({ page, app, lif }) => {
    await lif.create('Offline Beta', { body: 'The body of Beta.' });
    await app.goto('/items');
    // The drawer's code is here; only the item's own query fails from now on.
    await app.items.row('Offline Alpha').click();
    await expect(app.items.drawerTitle('Offline Alpha')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/item=/);
    await lif.stopServer();
    await app.items.row('Offline Beta').click();
    const failed = page.getByRole('alert').filter({ hasText: 'The item could not be loaded' });
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(failed).toBeVisible();
    await lif.startServer();
    await expect(page.getByText('The body of Beta.')).toBeVisible({ timeout: 20_000 });
    await expect(failed).toHaveCount(0);
  });

  test('a dialog that could not load does not open by itself on the return', async ({ page, app, lif }) => {
    await page.route((url) => url.pathname.includes('/assets/help-dialog-'), (route) => route.abort('connectionrefused'));
    await app.goto('/items');
    await expect(app.items.row('Offline Alpha')).toBeVisible();
    await lif.stopServer();
    await expect(page.getByTestId('connection')).toContainText('Reconnecting…');
    await page.keyboard.press('?');
    await expect(page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' }).first()).toBeVisible();
    await page.unrouteAll();
    await lif.startServer();
    await expect(page.getByTestId('connection')).toContainText('Live', { timeout: 20_000 });
    // Time for a load on the return to arrive and draw.
    await page.waitForTimeout(1000);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
