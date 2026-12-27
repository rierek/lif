import { test, expect } from './fixtures';
import { closeColumns, openColumns, viewButton } from './pages';

test.describe('the bar and the table', () => {
  test('one bar holds the search, the view button and Keys and legend in a row; the table sits right under it', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'desk', 'On a phone the bar wraps.');
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();

    const search = (await page.getByRole('button', { name: 'Search this list' }).boundingBox())!;
    const view = (await viewButton(page).boundingBox())!;
    const help = (await page.getByRole('button', { name: 'Keys and legend' }).boundingBox())!;
    const head = (await page.getByRole('columnheader').first().boundingBox())!;

    // Same row: the centres sit within a few px of each other.
    for (const box of [view, help]) expect(Math.abs(box.y + box.height / 2 - (search.y + search.height / 2))).toBeLessThan(6);
    // The table starts right below the bar.
    expect(head.y - (search.y + search.height)).toBeLessThan(40);
  });

  test('"Columns" of the view button hides the Status column', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await openColumns(page);
    await page.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await closeColumns(page);
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeHidden();
  });

  test('on a phone the whole bar stays in one row, also with three digits', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'phone', 'phone width only');
    for (let n = 0; n < 100; n++) await lif.create(`Item ${n}`);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('[data-slot="result"]')).toHaveText('100 items');
    const middle = async (loc: ReturnType<typeof page.locator>) => {
      const box = (await loc.boundingBox())!;
      return Math.round(box.y + box.height / 2);
    };
    const ready = await middle(page.getByTestId('filter-ready'));
    for (const name of ['Search this list', 'Filter', 'Sort', /^View: /, 'Keys and legend']) expect(Math.abs((await middle(page.getByRole('button', { name }))) - ready)).toBeLessThan(6);
    // Under the bar the page does not scroll sideways.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });

  test('showing a column and hiding it again leaves the URL clean', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();
    // Priority is hidden on a phone and shown on a desk: the toggle goes there and back on either.
    const priority = page.getByRole('columnheader', { name: 'Priority' });
    const shown = await priority.isVisible();
    await openColumns(page);
    await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
    await expect.poll(() => priority.isVisible()).toBe(!shown);
    await expect(page).toHaveURL(/(hide|show)=/);
    await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
    await expect.poll(() => priority.isVisible()).toBe(shown);
    await expect(page).not.toHaveURL(/(hide|show)=/);
  });

  test('a column shown on a phone is a difference from its default: a wide window keeps every wide default', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'phone', 'phone width only');
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();
    await openColumns(page);
    await page.getByRole('menuitemcheckbox', { name: 'ID' }).click();
    await closeColumns(page);
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    // Only the one column is in the URL, not the whole list of the phone default.
    expect(new URL(page.url()).search).toBe('?show=id');

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const column of ['Status', 'Type', 'Priority', 'ID', 'Title'])
      await expect(page.getByRole('columnheader', { name: column })).toBeVisible();

    // A change at this width keeps the choice made on the phone, and the phone shows it again.
    await page.getByRole('button', { name: 'Search this list' }).click();
    await page.getByRole('searchbox').fill('Alpha');
    await expect(page).toHaveURL(/show=id/);
    await expect(page).toHaveURL(/q=Alpha/);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeHidden();
  });
});

test('with the search open the bar stays in one row beside a docked sidebar, and Keys and legend never stands alone', async ({ page, lif }, info) => {
  test.skip(info.project.name !== 'desk', 'On a phone the open search takes a row of its own.');
  await lif.create('Alpha', { status: 'todo' });
  for (const width of [820, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['items?q=Alpha', 'items?view=roadmap&q=Alpha', 'items?view=waves&q=Alpha', 'archive?q=Alpha', 'items?view=board&q=Alpha']) {
      await page.goto(`${lif.baseURL}/${path}`);
      const bar = page.locator('[data-slot="data-view-toolbar"]');
      const middle = async (name: string | RegExp) => {
        const box = (await bar.getByRole('button', { name }).first().boundingBox())!;
        return box.y + box.height / 2;
      };
      await expect(bar.getByRole('searchbox')).toBeVisible();
      const help = await middle(/^Keys and legend/);
      // The view button of the Archive is "Columns". The Board has a button more: there "Group by" wraps along with Help.
      const beside = await middle(path.startsWith('archive') ? /^Columns/ : path.includes('board') ? /^Group/ : /^View:/);
      expect(Math.abs(help - beside), `${width} ${path}`).toBeLessThan(6);
      if (!path.includes('board')) expect(Math.abs(help - (await middle('Filter'))), `${width} ${path}`).toBeLessThan(6);
    }
  }
});
