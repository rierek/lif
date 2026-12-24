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
    { part: 'the item drawer', chunk: 'item-details', ask: (page: Page) => page.getByRole('row', { name: /Lz Alpha/ }).click() },
    { part: 'the Trash page', chunk: 'trash', ask: (page: Page) => page.getByRole('navigation').getByRole('link', { name: 'Trash' }).click() }
  ]) {
    test(`${part}: the page stays and offers Reload`, async ({ page, app }) => {
      await lose(page, chunk);
      if (refuse) await refuseSearch(page, refuse, 'invalid search query');
      await app.goto('/items');
      await expect(app.items.row('Lz Alpha')).toBeVisible();
      await ask(page);
      const notice = page.getByRole('alert').filter({ hasText: 'A part of the page could not be loaded.' });
      await expect(notice).toBeVisible();
      await expect(notice.getByRole('button', { name: 'Reload' })).toBeVisible();
      await expect(app.shell.navigation()).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    });
  }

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
