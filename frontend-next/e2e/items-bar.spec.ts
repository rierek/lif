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

  test('Columns in the bar hides the Status column', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeHidden();
  });

  test('on a phone Blocked, Blocking, the count and Columns share the second row, also with three digits', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'phone', 'phone width only');
    for (let n = 0; n < 100; n++) await lif.create(`Item ${n}`);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('[data-slot="result"]')).toHaveText('100 items');
    const top = async (loc: ReturnType<typeof page.locator>) => Math.round((await loc.boundingBox())!.y);
    const blocked = await top(page.getByTestId('filter-blocked'));
    expect(await top(page.getByTestId('filter-blocking'))).toBe(blocked);
    expect(await top(page.locator('[data-slot="result"]'))).toBeGreaterThanOrEqual(blocked - 6);
    expect(await top(page.getByRole('button', { name: 'Columns' }))).toBeLessThanOrEqual(blocked + 6);
    expect(blocked).toBeGreaterThan(await top(page.getByRole('searchbox')));
  });
});
