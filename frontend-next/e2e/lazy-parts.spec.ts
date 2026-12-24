import type { Page } from '@playwright/test';
import { test, expect } from './app';

// A part that loads on demand and does not arrive (an old tab after a deploy asks for files that are gone): the page stays and says so.

/** Answers every request for the chunk `name` with 404, as the server does for the files of an older build. */
const lose = (page: Page, name: string) => page.route((url) => url.pathname.includes(`/assets/${name}-`), (route) => route.fulfill({ status: 404 }));

test.describe('a part that cannot be loaded', () => {
  test.beforeEach(async ({ lif }) => {
    await lif.create('Lz Alpha', { status: 'todo' });
  });

  for (const { part, chunk, ask } of [
    { part: 'the empty result of a search', chunk: 'found-nothing', ask: (page: Page) => page.goto(`${page.url()}?q=zzzzqq`) },
    { part: 'the error of a search', chunk: 'alert', ask: (page: Page) => page.goto(`${page.url()}?q=%22unclosed`) },
    { part: 'the item drawer', chunk: 'item-details', ask: (page: Page) => page.getByRole('row', { name: /Lz Alpha/ }).click() },
    { part: 'the Trash page', chunk: 'trash', ask: (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Trash' }).click() }
  ]) {
    test(`${part}: the page stays and offers Reload`, async ({ page, app }) => {
      await lose(page, chunk);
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

  for (const { menu, chunk, open } of [
    { menu: 'the row menu', chunk: 'data-table-menus', open: (page: Page) => page.getByRole('button', { name: /^Row actions/ }).first().click() },
    { menu: 'the filter', chunk: 'data-view-toolbar-popovers', open: (page: Page) => page.getByRole('button', { name: 'Filter' }).click() }
  ]) {
    test(`${menu}: a menu that cannot be loaded says so`, async ({ page, app }, testInfo) => {
      test.skip(testInfo.project.name === 'phone', 'desk only');
      await lose(page, chunk);
      const logged: string[] = [];
      page.on('console', (message) => message.type() === 'error' && logged.push(message.text()));
      await app.goto('/items');
      await expect(app.items.row('Lz Alpha')).toBeVisible();
      await open(page);
      await expect(page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' })).toBeVisible();
      // The error itself is not swallowed.
      expect(logged.join('\n')).toContain(chunk);
    });
  }

  test('a drawer that cannot be loaded gives the list its width back when closed, and opening loads it again', async ({ page, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await lose(page, 'item-details');
    await app.goto('/items');
    const grid = page.getByRole('grid');
    await expect(app.items.row('Lz Alpha')).toBeVisible();
    const width = (await grid.boundingBox())!.width;
    await app.items.row('Lz Alpha').click();
    const notice = page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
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
    await expect(page.getByRole('button', { name: 'Search items' })).toBeVisible();
    await expect(app.items.row('Lz Alpha')).toBeVisible();
    await page.unrouteAll();
    await notice.getByRole('button', { name: 'Reload' }).click();
    await expect(notice).toHaveCount(0);
    await app.bulk.box('Lz Alpha').check();
    await expect(app.bulk.count()).toHaveText('1 selected');
  });
});
