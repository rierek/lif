import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The Archive view (beans-mi1a): the archived items on a feed of their own, Unarchive from a row and from the drawer, the empty and
// narrowed states, and the two ways in from elsewhere: the message after archiving and a palette search that finds nothing live.

const archive = (lif: { graphql: (query: string) => Promise<unknown> }, id: string) => lif.graphql(`mutation { archiveItem(id: "${id}") }`);
const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
/** The titles of the rows, top to bottom. */
const titles = (page: Page) => page.locator('[data-archive-view] tbody [data-testid="title"]');
/** A finished item with a time of its last change of its own, which the order of the archive reads. */
async function seed(lif: { lifPath: string; waitCount: (count: number) => Promise<void>; writeItems: (count: number, from?: number) => string[] }, n: number, title: string, updated: string) {
  const [first] = lif.writeItems(1, 90 + n);
  const id = `${first!}x`;
  writeFileSync(join(lif.lifPath, `${id}--seed.md`), `---\n# ${id}\ntitle: ${title}\nstatus: completed\ntype: task\nupdated_at: ${updated}\n---\n`);
  await lif.waitCount(2 * (n + 1));
  return id;
}
/** Where the file of an item lies. */
const archived = (lif: { lifPath: string }, id: string) => {
  const dir = join(lif.lifPath, 'archive');
  return existsSync(dir) && readdirSync(dir).some((name) => name.startsWith(`${id}--`));
};

/** The `subscribe` frames of the archive feed the page sent, and the `complete` frames. */
function watchFeed(page: Page) {
  const feed = { opened: [] as string[], completed: [] as string[] };
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      const frame = JSON.parse(String(payload)) as { id?: string; type: string; payload?: { variables?: { onlyArchived?: boolean } } };
      if (frame.type === 'subscribe' && frame.payload?.variables?.onlyArchived) feed.opened.push(frame.id!);
      if (frame.type === 'complete') feed.completed.push(frame.id!);
    })
  );
  return feed;
}

test.describe('archive view', () => {
  test('the navigation lists Archive between Items and Trash; the view holds the archived items alone, on a feed that ends with it', async ({ lif, app, page }) => {
    const old = await seed(lif, 0, 'Old export', '2026-01-01T00:00:00Z');
    const done = await seed(lif, 1, 'Poster draft', '2026-06-01T00:00:00Z');
    await lif.create('Poster print');
    await archive(lif, old);
    await archive(lif, done);
    const feed = watchFeed(page);
    await app.goto('/items');
    await expect(app.items.domRow('Poster print')).toBeVisible();
    await expect(app.items.domRow('Poster draft')).toHaveCount(0);
    expect(feed.opened).toHaveLength(0);
    const names = await app.shell.navigation().getByRole('link').allTextContents();
    expect(names.map((name) => name.trim()).filter(Boolean)).toEqual(['Start', 'Items', 'Archive', 'Problems', 'Trash']);

    await app.shell.navigation().getByRole('link', { name: 'Archive' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Archive' })).toBeVisible();
    // Last changed first.
    await expect(titles(page)).toHaveText(['Poster draft', 'Old export']);
    await expect(page.getByTestId('section')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'New item' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^View: / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Ready/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sort: default order' }).click();
    await expect(page.getByText(/last changed first/)).toBeVisible();
    await page.keyboard.press('Escape');
    expect(feed.opened).toHaveLength(1);

    await app.shell.navigation().getByRole('link', { name: 'Items' }).click();
    await expect(app.items.domRow('Poster print')).toBeVisible();
    await expect(app.items.domRow('Old export')).toHaveCount(0);
    await expect.poll(() => feed.completed).toContain(feed.opened[0]);
  });

  test('search and sort narrow and order the archive; a search without a hit counts the archive', async ({ lif, app, page }) => {
    for (const title of ['Poster zebra', 'Flyer', 'Poster apple']) await archive(lif, await lif.create(title, { status: 'completed' }));
    await lif.create('Poster live');
    await app.goto('/archive?q=poster');
    await expect(titles(page)).toHaveText([/Poster/, /Poster/]);
    await app.goto('/archive?sort=title');
    await expect(titles(page)).toHaveText(['Flyer', 'Poster apple', 'Poster zebra']);
    await app.goto('/archive?q=nothing-like-this');
    await expect(page.getByTestId('found-nothing')).toContainText('Nothing in 3 items matches');
    await page.getByTestId('clear-search').click();
    await expect(titles(page)).toHaveCount(3);
  });

  test('an empty archive says what it is for', async ({ app, page }) => {
    await app.goto('/archive');
    await expect(page.getByRole('heading', { name: 'No archived items' })).toBeVisible();
    await expect(page.getByText('Finished items you archive are kept here.')).toBeVisible();
  });

  test('rows come and go without a reload, and offline they stay with Unarchive off', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    await app.goto('/archive');
    await expect(page.getByRole('heading', { name: 'No archived items' })).toBeVisible();
    await archive(lif, done);
    await expect(titles(page)).toHaveText(['Poster draft']);
    await lif.graphql(`mutation { updateItem(id: "${done}", input: { archived: false }) { id } }`);
    await expect(titles(page)).toHaveCount(0);
    await archive(lif, done);
    await expect(titles(page)).toHaveText(['Poster draft']);

    await titles(page).click();
    const button = app.items.drawer().getByRole('button', { name: 'Unarchive' });
    await expect(button).toBeEnabled();
    await lif.stopServer();
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute('title', 'The list may be out of date. Changes are paused.');
    await expect(titles(page)).toHaveText(['Poster draft']);
    await lif.startServer();
  });

  test('a row opens the drawer, and Unarchive there or in the row menu brings the item back to Items', async ({ lif, app, page }) => {
    const first = await lif.create('Poster draft', { status: 'completed' });
    const second = await lif.create('Poster print', { status: 'completed' });
    await archive(lif, first);
    await archive(lif, second);
    await app.goto('/archive');
    await titles(page).filter({ hasText: 'Poster draft' }).click();
    await expect(app.items.drawer().getByText('Archived. Unarchive it to change it.')).toBeVisible();
    await expect(app.edit.pencil()).toHaveCount(0);
    await app.items.drawer().getByRole('button', { name: 'Unarchive' }).click();
    await expect(said(page, 'Unarchived “Poster draft”.')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeVisible();
    await expect(titles(page)).toHaveText(['Poster print']);
    expect(archived(lif, first)).toBe(false);
    await app.items.closeButton().click();

    await app.items.rowMenu('Poster print').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy', 'Unarchive']);
    await app.items.menuEntry('Unarchive').click();
    await expect(titles(page)).toHaveCount(0);
    expect(archived(lif, second)).toBe(false);
    await app.shell.navigation().getByRole('link', { name: 'Items' }).click();
    await expect(app.items.domRow('Poster draft')).toBeVisible();
    await expect(app.items.domRow('Poster print')).toBeVisible();
  });

  test('a long title and a long ID stay inside the window', async ({ lif, app, page }) => {
    const [seed] = lif.writeItems(1);
    const id = `${seed}${'x'.repeat(40)}`;
    const title = `Rework the ${'very long '.repeat(20)}poster`;
    writeFileSync(join(lif.lifPath, `${id}--long.md`), `---\n# ${id}\ntitle: ${title}\nstatus: completed\ntype: task\n---\n`);
    await lif.waitCount(2);
    await archive(lif, id);
    await app.goto('/archive');
    await expect(titles(page)).toHaveText([title]);
    await titles(page).click();
    await expect(app.items.drawer().getByText('Archived', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test('"Open archive" takes the message and its Undo along', async ({ lif, app, page }) => {
    const id = await lif.create('Poster draft', { status: 'completed' });
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Archive').click();
    const messages = page.locator('#messages');
    await messages.getByRole('button', { name: 'Open archive' }).click();
    await expect(page).toHaveURL(/\/archive/);
    await expect(titles(page)).toHaveText(['Poster draft']);
    await expect(messages.getByRole('button', { name: 'Open archive' })).toHaveCount(0);
    await messages.getByRole('button', { name: 'Undo' }).click();
    await expect(messages).toContainText('Restored');
    await expect(titles(page)).toHaveCount(0);
  });

  test('"Open archive" marks and focuses the row of the item just archived, also far down the list', async ({ lif, app, page }) => {
    // Forty items changed later than the one archived here: its row is far below the fold.
    const newer = lif.writeItems(40);
    const [first] = lif.writeItems(1, 90);
    const id = `${first!}x`;
    writeFileSync(join(lif.lifPath, `${id}--seed.md`), `---\n# ${id}\ntitle: Poster draft\nstatus: completed\ntype: task\nupdated_at: 2026-01-01T00:00:00Z\n---\n`);
    await lif.waitCount(42);
    for (const other of newer) await lif.graphql(`mutation { updateItem(id: "${other}", input: { status: "completed" }) { id } }`);
    for (const other of newer) await archive(lif, other);
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Archive').click();
    await page.getByRole('button', { name: 'Open archive' }).click();
    const row = page.locator('[data-archive-view] tbody tr', { hasText: 'Poster draft' });
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    await expect(row).toHaveAttribute('aria-current', 'true');
    // On a phone the bottom bar lies over the page: the row ends above it.
    if (page.viewportSize()!.width < 768) {
      const bar = (await app.shell.bottomBar().boundingBox())!;
      await expect.poll(async () => (await row.boundingBox())!.y + (await row.boundingBox())!.height).toBeLessThanOrEqual(bar.y);
    }
  });

  const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
  const offer = (page: Page, text: string) => palette(page).getByRole('option', { name: `Search the archive for “${text}”` });
  /** The first row of the palette. */
  const lead = (page: Page) => palette(page).getByRole('option').first();
  async function type(page: Page, text: string) {
    if (!(await palette(page).isVisible())) await page.keyboard.press('Control+k');
    await palette(page).getByRole('combobox').fill(text);
  }

  test('the palette searches the archive for every text: first where nothing live matches, else last', async ({ lif, app, page }) => {
    await archive(lif, await lif.create('Rent the string lights', { status: 'completed' }));
    await lif.create('Book the market square');
    await app.goto('/items');
    await expect(app.items.domRow('Book the market square')).toBeVisible();

    await type(page, 'market');
    await expect(lead(page)).toHaveText(/Book the market square/);
    await expect(palette(page).getByRole('option').last()).toHaveText('Search the archive for “market”');

    await type(page, 'Rent the string lights');
    await expect(palette(page).getByText('No item outside the archive matches “Rent the string lights”.')).toBeVisible();
    await expect(palette(page).getByRole('option')).toHaveText(['Search the archive for “Rent the string lights”', /^New item “Rent the string lights”/, 'Search in: title, description…']);
    await expect(lead(page)).toHaveAttribute('data-highlighted');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/archive/);
    await expect(titles(page)).toHaveText(['Rent the string lights']);

    // A title that exists nowhere: "New item" stays first, the archive last.
    await app.goto('/items');
    await expect(app.items.domRow('Book the market square')).toBeVisible();
    await type(page, 'zzqx');
    await expect(palette(page).getByText('Nothing matches “zzqx”.')).toBeVisible();
    await expect(palette(page).getByRole('option')).toHaveText([/^New item “zzqx”/, 'Search the archive for “zzqx”', 'Search in: title, description…']);
  });

  test('an exact archived ID, in any letter case, leads the palette and opens the item, also when a live title names it', async ({ lif, app, page }) => {
    const gone = await lif.create('Poster draft', { status: 'completed' });
    await archive(lif, gone);
    await lif.create(`Follow up ${gone}`);
    await app.goto('/items');
    for (const typed of [gone, gone.toUpperCase()]) {
      await type(page, typed);
      await expect(lead(page)).toHaveText(/^Poster draft/);
      await expect(lead(page)).toHaveAttribute('data-highlighted');
      await expect(offer(page, typed)).toBeVisible();
      await page.keyboard.press('Enter');
      await expect(app.items.drawerTitle('Poster draft')).toBeVisible();
      await expect(page).toHaveURL(/\/items\?/);
      await app.items.closeButton().click();
    }
  });

  test('until the server has named the archived item of the ID, no live hit can be opened', async ({ lif, app, page }) => {
    const gone = await lif.create('Poster draft', { status: 'completed' });
    await archive(lif, gone);
    // More hits than the palette shows: "Show all" stands among them.
    for (let n = 1; n <= 9; n++) await lif.create(`Follow up ${n} ${gone}`);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      async (route) => {
        if (`${route.request().url()}${route.request().postData()}`.includes('ItemState')) await held;
        await route.fallback();
      }
    );
    await app.goto('/items');
    await type(page, gone);
    const hit = palette(page).getByRole('option', { name: /^Follow up/ }).first();
    const searchIn = palette(page).getByRole('option', { name: /^Search in:/ });
    const showAll = palette(page).getByRole('option', { name: 'Show all 9 in the list' });
    await expect(hit).toHaveAttribute('aria-disabled', 'true');
    await expect(searchIn).toHaveAttribute('aria-disabled', 'true');
    await expect(showAll).toHaveAttribute('aria-disabled', 'true');
    release();
    await expect(lead(page)).toHaveText(/^Poster draft/);
    await expect(hit).not.toHaveAttribute('aria-disabled', 'true');
    await expect(searchIn).not.toHaveAttribute('aria-disabled', 'true');
    await expect(showAll).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('the archived item of the ID as the only hit still offers where to search', async ({ lif, app, page }) => {
    const gone = await lif.create('Poster draft', { status: 'completed' });
    await archive(lif, gone);
    await app.goto('/items');
    await type(page, gone);
    await expect(lead(page)).toHaveText(/^Poster draft/);
    await expect(palette(page).getByRole('option', { name: /^Search in:/ })).toBeVisible();
  });

  test('the palette keeps the drawer of the Archive view: a hit opens there, and Edit opens its form there', async ({ lif, app, page }) => {
    await archive(lif, await lif.create('Poster draft', { status: 'completed' }));
    await lif.create('Flyer');
    await app.goto('/archive');
    await expect(titles(page)).toHaveText(['Poster draft']);
    await type(page, 'flyer');
    await palette(page).getByRole('option', { name: /^Flyer/ }).click();
    await expect(app.items.drawerTitle('Flyer')).toBeVisible();
    await expect(page).toHaveURL(/\/archive\?/);
    await page.keyboard.press('Control+k');
    await palette(page).getByRole('option', { name: /^Edit(?! tags)/ }).click();
    await expect(app.edit.title()).toHaveValue('Flyer');
    await expect(page).toHaveURL(/\/archive\?/);
  });

  test('an archived child names the parent it inherits from by its title', async ({ lif, app }) => {
    const parent = await lif.create('Winter market', { type: 'epic' });
    const child = await lif.create('Poster draft', { status: 'completed', parent });
    await lif.graphql(`mutation { updateItem(id: "${parent}", input: { status: "completed" }) { id } }`);
    await archive(lif, parent);
    await archive(lif, child);
    await app.goto(`/items?item=${child}`);
    await expect(app.items.drawer().getByTestId('implicit-status')).toContainText('completed from Winter market');
  });

  test('a list search without a hit leads to the same search in the archive', async ({ lif, app, page }) => {
    await archive(lif, await lif.create('Poster draft', { status: 'completed' }));
    await lif.create('Flyer');
    await app.goto('/items?q=poster');
    await page.getByRole('button', { name: 'Search the archive' }).click();
    await expect(page).toHaveURL(/\/archive\?q=poster/);
    await expect(titles(page)).toHaveText(['Poster draft']);
    await expect(page.locator('[data-archive-view] tbody tr')).toBeFocused();
  });

  test.describe('a touch tablet', () => {
    test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });
    test('shows the reason under the paused button too', async ({ lif, app, page }, info) => {
      test.skip(info.project.name !== 'desk', 'one touch tablet is enough');
      const gone = await lif.create('Poster draft', { status: 'completed' });
      await archive(lif, gone);
      await app.goto(`/items?item=${gone}`);
      const button = app.items.drawer().getByRole('button', { name: 'Unarchive' });
      await expect(button).toBeEnabled();
      await lif.stopServer();
      await expect(button).toBeDisabled();
      await expect(app.items.drawer().getByText('The list may be out of date. Changes are paused.')).toBeVisible();
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
      await lif.startServer();
    });
  });
});
