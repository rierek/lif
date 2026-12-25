import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import type { App } from './pages';

// Archive and Unarchive of checked rows (beans-97fm): one write for all, without a question, with Undo; in the Archive view the bar
// offers Unarchive alone; on a phone there are neither boxes nor a bar.

const archive = (lif: { graphql: (query: string) => Promise<unknown> }, id: string) => lif.graphql(`mutation { archiveItem(id: "${id}") }`);
/** Where the file of an item lies. */
function place(lif: { lifPath: string }, id: string): 'live' | 'archive' | undefined {
  const holds = (dir: string) => existsSync(dir) && readdirSync(dir, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name.startsWith(`${id}--`));
  if (holds(lif.lifPath)) return 'live';
  if (holds(join(lif.lifPath, 'archive'))) return 'archive';
}
/** A button of the bar, out of "More" when the row holds no room for it. */
async function press(app: App, page: Page, name: string) {
  const button = app.bulk.action(name);
  if (!(await button.isVisible())) await app.bulk.more().click();
  await page.getByRole('button', { name, exact: true }).click();
}
const archiveTitle = (page: Page, title: string) => page.locator('[data-archive-view] tbody tr', { hasText: title });

test.describe('bulk archive', () => {
  test.beforeEach(({ page }) => test.skip(page.viewportSize()!.width < 768, 'the phone has no boxes and no bar'));

  test('archives the finished checked rows without a question, leaves the others checked, and Undo brings them back', async ({ lif, app, page }) => {
    const done = [];
    for (const title of ['Bulk a', 'Bulk b', 'Bulk c']) done.push(await lif.create(title, { status: 'completed' }));
    const open = await lif.create('Bulk open');
    await app.goto('/items');
    for (const title of ['Bulk a', 'Bulk b', 'Bulk c', 'Bulk open']) await app.bulk.box(title).check();
    await press(app, page, 'Archive 3 of 4');
    await expect(app.bulk.done()).toHaveText('Archived 3 items.');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const title of ['Bulk a', 'Bulk b', 'Bulk c']) await expect(app.items.domRow(title)).toHaveCount(0);
    await expect(app.bulk.count()).toHaveText('1 selected');
    await expect(app.bulk.box('Bulk open')).toBeChecked();
    for (const id of done) expect(place(lif, id)).toBe('archive');
    expect(place(lif, open)).toBe('live');
    await expect(app.bulk.action('Archive')).toHaveAttribute('aria-disabled', 'true');

    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 3 items');
    for (const id of done) expect(place(lif, id)).toBe('live');
    await expect(app.items.domRow('Bulk a')).toBeVisible();
  });

  test('the palette archives checked rows through the same write', async ({ lif, app, page }) => {
    const id = await lif.create('Bulk a', { status: 'completed' });
    await lif.create('Bulk open');
    await app.goto('/items');
    await app.bulk.box('Bulk a').check();
    await app.bulk.box('Bulk open').check();
    await page.keyboard.press('Control+k');
    await page.getByRole('option', { name: /^Archive/ }).click();
    await expect(app.bulk.done()).toHaveText('Archived 1 item.');
    expect(place(lif, id)).toBe('archive');
  });

  test('in the Archive view the bar offers Unarchive alone, for every checked row, with Undo', async ({ lif, app, page }) => {
    const ids = [];
    for (const title of ['Bulk a', 'Bulk b', 'Bulk c']) {
      const id = await lif.create(title, { status: 'completed' });
      await archive(lif, id);
      ids.push(id);
    }
    await app.goto('/archive');
    await app.bulk.box('Bulk a').check();
    await app.bulk.box('Bulk b').check();
    await expect(app.bulk.count()).toHaveText('2 selected');
    await expect(app.bulk.action('Unarchive')).toBeVisible();
    for (const name of ['Status', 'Tags', 'Archive']) await expect(app.bulk.action(name)).toHaveCount(0);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Find an item or action' }).getByText('selected')).toHaveCount(0);
    await page.keyboard.press('Escape');

    await press(app, page, 'Unarchive');
    await expect(app.bulk.done()).toHaveText('Unarchived 2 items.');
    await expect(archiveTitle(page, 'Bulk a')).toHaveCount(0);
    await expect(archiveTitle(page, 'Bulk c')).toHaveCount(1);
    expect(ids.map((id) => place(lif, id))).toEqual(['live', 'live', 'archive']);
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 2 items');
    await expect(archiveTitle(page, 'Bulk a')).toHaveCount(1);
    expect(ids.map((id) => place(lif, id))).toEqual(['archive', 'archive', 'archive']);
  });

  test('Undo of an Archive does nothing once an item changed, and names it', async ({ lif, app, page }) => {
    const first = await lif.create('Bulk a', { status: 'completed' });
    const second = await lif.create('Bulk b', { status: 'completed' });
    await app.goto('/items');
    await app.bulk.box('Bulk a').check();
    await app.bulk.box('Bulk b').check();
    await press(app, page, 'Archive');
    await expect(app.bulk.done()).toHaveText('Archived 2 items.');
    lif.run(['update', second, '--priority', 'high']);
    await app.bulk.undo().click();
    await expect(app.bulk.problem()).toContainText('Nothing was undone. They are still archived.');
    await expect(app.bulk.failures()).toContainText(['Bulk b']);
    await expect(app.bulk.failures()).toContainText(['It changed since.']);
    await expect(app.bulk.problem()).not.toContainText('since you opened it');
    expect([place(lif, first), place(lif, second)]).toEqual(['archive', 'archive']);
  });

  test('"Archived 2 items." leads to the archive, at one of their rows', async ({ lif, app, page }) => {
    for (const title of ['Bulk a', 'Bulk b']) await lif.create(title, { status: 'completed' });
    await app.goto('/items');
    await app.bulk.box('Bulk a').check();
    await app.bulk.box('Bulk b').check();
    await press(app, page, 'Archive');
    await expect(app.bulk.done()).toHaveText('Archived 2 items.');
    await app.bulk.bar().getByRole('button', { name: 'Open archive' }).click();
    await expect(page).toHaveURL(/\/archive/);
    await expect(page.locator('[data-archive-view] tbody tr:focus')).toContainText('Bulk');
  });

  test('paused, the Archive view says why in the line of the bar and leaves the table head free', async ({ lif, app, page }) => {
    await archive(lif, await lif.create('Bulk a', { status: 'completed' }));
    await app.goto('/archive');
    await app.bulk.box('Bulk a').check();
    // The bar is a part that loads on demand: it must be there before the server goes.
    await expect(app.bulk.action('Unarchive')).toBeVisible();
    await lif.stopServer();
    const reason = page.getByTestId('bulk-blocked');
    await expect(reason).toHaveText('The list may be out of date. Changes are paused.');
    const bar = (await app.bulk.bar().boundingBox())!;
    const line = (await reason.boundingBox())!;
    expect(line.y + line.height).toBeLessThanOrEqual(bar.y + bar.height + 1);
    await lif.startServer();
  });

  test('a file in the way refuses the whole call: nothing moves and the item is named', async ({ lif, app, page }) => {
    const first = await lif.create('Bulk a', { status: 'completed' });
    const second = await lif.create('Bulk b', { status: 'completed' });
    const name = readdirSync(lif.lifPath).find((file) => file.startsWith(`${second}--`))!;
    mkdirSync(join(lif.lifPath, 'archive', name), { recursive: true });
    await app.goto('/items');
    await app.bulk.box('Bulk a').check();
    await app.bulk.box('Bulk b').check();
    await press(app, page, 'Archive');
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    await expect(app.bulk.failures()).toContainText(['Bulk b']);
    await expect(app.bulk.failures()).toContainText([`archive/${name}`]);
    expect([place(lif, first), place(lif, second)]).toEqual(['live', 'live']);
  });
});

test('a phone has no box and no bar, in Items and in the Archive view', async ({ lif, app, page }) => {
  test.skip(page.viewportSize()!.width >= 768, 'the desk has both');
  await lif.create('Bulk open', { status: 'completed' });
  await archive(lif, await lif.create('Bulk a', { status: 'completed' }));
  for (const path of ['/items', '/archive']) {
    await app.goto(path);
    await expect(app.items.domRow(path === '/items' ? 'Bulk open' : 'Bulk a')).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expect(app.bulk.bar()).toHaveCount(0);
  }
});
