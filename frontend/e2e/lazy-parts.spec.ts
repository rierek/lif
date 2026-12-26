import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { refuseSearch } from './pages';

// A part that loads on demand and does not arrive (an old tab after a deploy asks for files that are gone): the page stays and says so.

/** Answers every request for the chunk `name` with 404, as the server does for the files of an older build. */
const lose = (page: Page, name: string) => page.route((url) => url.pathname.includes(`/assets/${name}-`), (route) => route.fulfill({ status: 404 }));

test.describe('a part that cannot be loaded', () => {
  test.beforeEach(async ({ lif }) => {
    await lif.create('Lz Alpha', { status: 'todo' });
  });

  for (const { part, chunk, ask, refuse } of [
    { part: 'the empty result of a search', chunk: 'found-nothing', ask: (page: Page) => page.goto(`${page.url()}?q=zzzzqq`) },
    { part: 'the error of a search', chunk: 'alert', refuse: 'refused', ask: (page: Page) => page.goto(`${page.url()}?q=refused`) },
    { part: 'the Trash page', chunk: 'trash', ask: (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Trash' }).click() }
  ]) {
    test(`${part}: the page stays and offers Reload`, async ({ page, app }) => {
      await lose(page, chunk);
      if (refuse) await refuseSearch(page, refuse, 'invalid search query');
      const logged: string[] = [];
      page.on('console', (message) => message.type() === 'error' && logged.push(message.text()));
      await app.goto('/items');
      await expect(app.items.row('Lz Alpha')).toBeVisible();
      await ask(page);
      const notice = page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
      await expect(notice).toBeVisible();
      await expect(notice.getByRole('button', { name: 'Reload' })).toBeVisible();
      await expect(app.shell.navigation()).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
      expect(logged.join('\n')).toContain(chunk);
    });
  }

  test('the item drawer: its place names the item and offers Try again and Close, Reload after a failed try', async ({ page, app }) => {
    await lose(page, 'item-details');
    await app.goto('/items');
    await app.items.row('Lz Alpha').click();
    const notice = page.getByRole('alert').filter({ hasText: '“Lz Alpha” could not be opened.' });
    await expect(notice.getByRole('button')).toHaveText(['Try again', 'Close']);
    await expect(app.shell.navigation()).toBeAttached();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(notice.getByRole('button')).toHaveText(['Try again', 'Close', 'Reload']);
  });

  for (const { menu, chunk, trigger, popup } of [
    { menu: 'the row menu', chunk: 'data-table-menus', trigger: (page: Page) => page.getByRole('button', { name: /^Row actions/ }).first(), popup: 'menu' as const },
    { menu: 'the filter', chunk: 'data-view-toolbar-popovers', trigger: (page: Page) => page.getByRole('button', { name: 'Filter' }), popup: 'dialog' as const }
  ]) {
    test(`${menu}: a hover stays quiet, opening it says that it cannot be loaded, a later load takes that back`, async ({ page, app }, testInfo) => {
      test.skip(testInfo.project.name === 'phone', 'desk only');
      await lose(page, chunk);
      const logged: string[] = [];
      page.on('console', (message) => message.type() === 'error' && logged.push(message.text()));
      await app.goto('/items');
      await expect(app.items.row('Lz Alpha')).toBeVisible();
      const notice = page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
      const answered = page.waitForResponse((response) => response.url().includes(`/assets/${chunk}-`));
      await trigger(page).hover();
      await answered;
      // Time for a failure to show itself, were it reported.
      await page.waitForTimeout(300);
      await expect(notice).toHaveCount(0);
      await trigger(page).click();
      await expect(notice).toBeVisible();
      // The error itself is not swallowed.
      expect(logged.join('\n')).toContain(chunk);
      await page.unrouteAll();
      await trigger(page).click();
      await expect(page.getByRole(popup)).toBeVisible();
      await expect(notice).toHaveCount(0);
    });
  }

  test('a key on a saved view whose part cannot be loaded says so', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await lose(page, 'manage');
    await app.goto('/items');
    await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: /^Ready(,|$)/ }).focus();
    await page.keyboard.press('F2');
    await expect(page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' })).toBeVisible();
  });

  test('a drawer closed before its load fails does not leave the list narrow', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    let fail = () => {};
    const failing = new Promise<void>((resolve) => (fail = resolve));
    await page.route(
      (url) => url.pathname.includes('/assets/item-details-'),
      async (route) => {
        await failing;
        await route.fulfill({ status: 404 });
      }
    );
    await app.goto('/items');
    const grid = page.getByRole('grid');
    await expect(app.items.row('Lz Alpha')).toBeVisible();
    const width = (await grid.boundingBox())!.width;
    const narrowed = async () => (await grid.boundingBox())!.width;
    await app.items.row('Lz Alpha').click();
    await expect.poll(narrowed).toBeLessThan(width);
    await page.goBack();
    await expect(page).not.toHaveURL(/item=/);
    fail();
    await expect.poll(narrowed).toBe(width);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a drawer that cannot be loaded gives the list its width back when closed, and opening loads it again', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await lose(page, 'item-details');
    await app.goto('/items');
    const grid = page.getByRole('grid');
    await expect(app.items.row('Lz Alpha')).toBeVisible();
    const width = (await grid.boundingBox())!.width;
    await app.items.row('Lz Alpha').click();
    const notice = page.getByRole('alert').filter({ hasText: 'could not be opened.' });
    await expect(notice).toBeVisible();
    await page.goBack();
    await expect(notice).toHaveCount(0);
    await expect.poll(async () => (await grid.boundingBox())!.width).toBe(width);
    // The file is there again.
    await page.unrouteAll();
    await app.items.row('Lz Alpha').click();
    await expect(app.items.drawerTitle('Lz Alpha')).toBeVisible();
  });

  test('the bulk bar: the toolbar and the list stay, Reload loads the page anew', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await lose(page, 'bulk-bar');
    await app.goto('/items');
    await app.bulk.box('Lz Alpha').check();
    const notice = page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
    await expect(notice).toBeVisible();
    await expect(page.getByRole('button', { name: 'Search this list' })).toBeVisible();
    await expect(app.items.row('Lz Alpha')).toBeVisible();
    await page.unrouteAll();
    await notice.getByRole('button', { name: 'Reload' }).click();
    await expect(notice).toHaveCount(0);
    await app.bulk.box('Lz Alpha').check();
    await expect(app.bulk.count()).toHaveText('1 selected');
  });
});
