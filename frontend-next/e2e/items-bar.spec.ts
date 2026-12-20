import { test, expect } from './fixtures';

test.describe('the bar and the table', () => {
  test('one bar holds the search, the settings cog and Help in a row; the table sits right under it', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'desk', 'On a phone the bar wraps.');
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();

    const search = (await page.getByRole('button', { name: 'Search items' }).boundingBox())!;
    const cog = (await page.getByRole('button', { name: 'View settings' }).boundingBox())!;
    const help = (await page.getByRole('button', { name: 'Help' }).boundingBox())!;
    const head = (await page.getByRole('columnheader').first().boundingBox())!;

    // Same row: the centres sit within a few px of each other.
    for (const box of [cog, help]) expect(Math.abs(box.y + box.height / 2 - (search.y + search.height / 2))).toBeLessThan(6);
    // The table starts right below the bar.
    expect(head.y - (search.y + search.height)).toBeLessThan(40);
  });

  test('the Columns group of the settings cog hides the Status column', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await page.getByRole('button', { name: 'View settings' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeHidden();
  });

  test('on a phone the controls up to the view switch stay in one row, also with three digits', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'phone', 'phone width only');
    for (let n = 0; n < 100; n++) await lif.create(`Item ${n}`);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('[data-slot="result"]')).toHaveText('100 items');
    const middle = async (loc: ReturnType<typeof page.locator>) => {
      const box = (await loc.boundingBox())!;
      return Math.round(box.y + box.height / 2);
    };
    const blocked = await middle(page.getByTestId('filter-blocked'));
    expect(await middle(page.getByTestId('filter-blocking'))).toBe(blocked);
    // The view switch (List, Roadmap) takes the room of two 44 px buttons: at 390 px the cog and Help wrap into a second row until the toolbar rebuild (beans-c7fv).
    for (const name of ['Search items', 'Filter', 'Sort', 'List', 'Roadmap']) expect(Math.abs((await middle(page.getByRole('button', { name }))) - blocked)).toBeLessThan(6);
  });

  test('showing a column and hiding it again leaves the URL clean', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();
    // Priority is hidden on a phone and shown on a desk: the toggle goes there and back on either.
    const priority = page.getByRole('columnheader', { name: 'Priority' });
    const shown = await priority.isVisible();
    await page.getByRole('button', { name: 'View settings' }).click();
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
    await page.getByRole('button', { name: 'View settings' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'ID' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    // Only the one column is in the URL, not the whole list of the phone default.
    expect(new URL(page.url()).search).toBe('?show=id');

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const column of ['Status', 'Type', 'Priority', 'ID', 'Title'])
      await expect(page.getByRole('columnheader', { name: column })).toBeVisible();

    // A change at this width keeps the choice made on the phone, and the phone shows it again.
    await page.getByRole('button', { name: 'Search items' }).click();
    await page.getByRole('searchbox').fill('Alpha');
    await expect(page).toHaveURL(/show=id/);
    await expect(page).toHaveURL(/q=Alpha/);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeHidden();
  });
});
