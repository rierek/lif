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
    // The table starts right below the bar (measured 13 px: the bar margin plus the header padding).
    expect(head.y - (search.y + search.height)).toBeLessThan(20);
  });

  test('with the drawer open the bar stays one row: Filter, Sort and Columns are icons with their names', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'desk', 'The docked drawer is a desk layout.');
    const id = await lif.create('Alpha');
    await lif.create('Beta');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();
    const bar = async () => {
      const search = (await page.getByRole('searchbox').boundingBox())!;
      const head = (await page.getByRole('columnheader').first().boundingBox())!;
      return { search, head };
    };
    const closed = await bar();
    await page.goto(`${lif.baseURL}/items?item=${id}`);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('grid')).toBeVisible();
    const open = await bar();
    // The pane is about half as wide, yet the table starts as far below the search box as before: no second row.
    expect(Math.abs(open.head.y - open.search.y - (closed.head.y - closed.search.y))).toBeLessThan(2);
    for (const name of ['Filter', 'Sort', 'Columns']) {
      const button = page.getByRole('button', { name });
      await expect(button).toHaveAttribute('title', name);
      expect((await button.boundingBox())!.width).toBeLessThan(60); // the word takes no room
    }
    const right = (await page.getByRole('button', { name: 'Columns' }).boundingBox())!;
    const pane = (await page.getByRole('grid').boundingBox())!;
    expect(right.x + right.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
    await expect(page.locator('[data-slot="result"]')).toBeVisible();
  });

  test('the Status column shows without section headings, and Columns in the bar hides it', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    // The section headings carry the status; the menu still offers the column.
    await expect(page.getByTestId('section').first()).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
    await page.getByRole('searchbox').fill('Alpha');
    await expect(page.getByRole('row', { name: /Alpha/ })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Status' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'Status' })).toBeHidden();
  });

  test('on a phone Blocked sits beside the group; Blocking, the count and Columns share the second row, also with three digits', async ({ page, lif }, info) => {
    test.skip(info.project.name !== 'phone', 'phone width only');
    for (let n = 0; n < 100; n++) await lif.create(`Item ${n}`);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('[data-slot="result"]')).toHaveText('100 items');
    const middle = async (loc: ReturnType<typeof page.locator>) => {
      const box = (await loc.boundingBox())!;
      return Math.round(box.y + box.height / 2);
    };
    // Filter and Sort are icons here, so Blocked fits beside the group.
    expect(Math.abs((await middle(page.getByTestId('filter-blocked'))) - (await middle(page.getByRole('searchbox'))))).toBeLessThan(6);
    const blocking = await middle(page.getByTestId('filter-blocking'));
    expect(Math.abs((await middle(page.locator('[data-slot="result"]'))) - blocking)).toBeLessThan(6);
    expect(Math.abs((await middle(page.getByRole('button', { name: 'Columns' }))) - blocking)).toBeLessThan(6);
    expect(blocking).toBeGreaterThan(await middle(page.getByRole('searchbox')));
  });

  test('showing a column and hiding it again leaves the URL clean', async ({ page, lif }) => {
    await lif.create('Alpha');
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('grid')).toBeVisible();
    // Priority is hidden on a phone and shown on a desk: the toggle goes there and back on either.
    const priority = page.getByRole('columnheader', { name: 'Priority' });
    const shown = await priority.isVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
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
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'ID' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    // Only the one column is in the URL, not the whole list of the phone default.
    expect(new URL(page.url()).search).toBe('?show=id');

    await page.setViewportSize({ width: 1280, height: 800 });
    for (const column of ['Type', 'Priority', 'ID', 'Title'])
      await expect(page.getByRole('columnheader', { name: column })).toBeVisible();

    // A change at this width keeps the choice made on the phone, and the phone shows it again.
    await page.getByRole('searchbox').fill('Alpha');
    await expect(page).toHaveURL(/show=id/);
    await expect(page).toHaveURL(/q=Alpha/);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeHidden();
  });
});
