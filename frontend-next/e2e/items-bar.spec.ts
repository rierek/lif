import { test, expect } from './fixtures';

test.describe('the bar and the table', () => {
  test('one bar holds the search, the count and Columns; the table sits right under it', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'desk', 'On a phone the bar wraps.');
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();

    const search = (await page.getByRole('searchbox').boundingBox())!;
    const columns = (await page.getByRole('button', { name: 'Columns' }).boundingBox())!;
    const count = (await page.locator('[data-slot="result"]').boundingBox())!;
    const head = (await page.getByRole('columnheader').first().boundingBox())!;

    // Same row: the three centres sit within a few px of each other.
    for (const box of [columns, count]) expect(Math.abs(box.y + box.height / 2 - (search.y + search.height / 2))).toBeLessThan(6);
    // The table starts right below the bar.
    expect(head.y - (search.y + search.height)).toBeLessThan(40);
  });

  test('Columns in the bar hides a column of the table', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeHidden();
  });
});
