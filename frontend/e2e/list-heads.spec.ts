import type { Page } from '@playwright/test';
import { expect, test } from './app';
import { openColumns } from './pages';

// The column heads of List and Roadmap against the real server. A test names the criterion of the build contract it shows.

const head = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}, column menu`) });
const view = (page: Page) => new URL(page.url()).searchParams;
const order = (page: Page) => page.locator('[data-column-head]').evaluateAll((all) => all.map((each) => each.getAttribute('data-column-head')));

test.beforeEach(async ({ lif }, testInfo) => {
  test.skip(testInfo.project.name !== 'desk', 'desktop only');
  await lif.create('demo-alpha');
  await lif.create('demo-beta', { status: 'in-progress' });
});

test('criterion 9: a head of the List sorts, filters as the Filter button does, moves and hides its column', async ({ page, app }) => {
  await app.goto('/items');
  await head(page, 'Status').click();
  await page.getByRole('menuitemradio', { name: 'Ascending' }).click();
  await expect.poll(() => view(page).getAll('sort').length).toBe(1);
  await page.getByRole('menuitem', { name: /^Filter/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'todo', exact: true }).click();
  await expect(page.getByRole('row', { name: /demo-alpha/ })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /demo-beta/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Show all Status' })).toBeVisible();
  await expect(head(page, 'Status')).toHaveAccessibleName('Status, column menu, sorted ascending, filtered');
  await head(page, 'Status').click();
  await page.getByRole('menuitem', { name: 'Move left' }).click();
  await expect(head(page, 'Status')).toBeFocused();
  await expect.poll(() => view(page).getAll('colorder')).toEqual(['type', 'title', 'status', 'id', 'blocked', 'priority', 'tags']);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(['type', 'title', 'status', 'id', 'blocked', 'priority']);
  await head(page, 'Status').click();
  await page.getByRole('menuitem', { name: 'Hide column' }).click();
  await expect.poll(() => order(page)).toEqual(['type', 'title', 'id', 'blocked', 'priority']);
});

test('criterion 10: the heads of List and Roadmap show ⌄ without hover', async ({ page, app }) => {
  await app.goto('/items');
  for (const title of ['Type', 'Title', 'ID', 'Status', 'Priority']) await expect(head(page, title).locator('svg.lucide-chevron-down')).toBeVisible();
  await app.goto('/items?view=roadmap');
  for (const title of ['Title', 'ID', 'Status', 'Blocked', 'Progress']) await expect(head(page, title).locator('svg.lucide-chevron-down')).toBeVisible();
});

test('criterion 18: the group head starts behind the box column whatever columns are moved or hidden', async ({ page, app }) => {
  for (const query of ['', '?colorder=id&colorder=type&colorder=title', '?hide=title&hide=type']) {
    await app.goto(`/items${query}`);
    const row = page.getByRole('row', { name: /^todo, 1 item/ });
    await expect(row.getByRole('checkbox', { name: 'Select all todo' })).toBeAttached();
    const cells = row.getByRole('gridcell');
    await expect(cells).toHaveCount(2);
    const [box, label] = [(await cells.nth(0).boundingBox())!, (await cells.nth(1).boundingBox())!];
    expect(Math.abs(label.x - (box.x + box.width))).toBeLessThan(1);
  }
});

test('the heads stay while a filter leaves no rows, in List and Roadmap', async ({ page, app }) => {
  const value = (name: string) => page.getByRole('menuitemcheckbox', { name, exact: true });
  const none = page.getByTestId('found-nothing');
  for (const url of ['/items', '/items?view=roadmap']) {
    await app.goto(url);
    await head(page, 'Status').click();
    await page.getByRole('menuitem', { name: /^Filter/ }).click();
    // All off, then one value on: the menu stays open.
    await value('All').click();
    await expect(none).toBeAttached();
    await value('todo').click();
    await expect(page.getByText('demo-alpha').first()).toBeAttached();
    await expect(value('All')).toHaveAttribute('aria-checked', 'mixed');
    // And off one by one until no row is left.
    await value('All').click();
    await value('todo').click();
    await value('in-progress').click();
    await expect(none).toBeAttached();
    await expect(value('All')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(head(page, 'Status')).toBeVisible();
  }
});

test('the heads read in full, and the title column cannot be hidden', async ({ page, app }) => {
  const cut = () =>
    page
      .locator(':is(th, [role="columnheader"]) *')
      .evaluateAll((all) => all.filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX !== 'visible').map((el) => el.textContent));
  for (const url of ['/items', '/items?view=roadmap']) {
    await app.goto(url);
    await expect(head(page, 'Blocked')).toBeVisible();
    expect(await cut()).toEqual([]);
  }
  await app.goto('/items');
  await head(page, 'Title').click();
  await expect(page.getByRole('menuitem', { name: 'Move left' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Hide column' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openColumns(page);
  await expect(page.getByRole('menuitemcheckbox', { name: 'Title' })).toBeDisabled();
});

test('the head menu stays open while "All" goes off and on again, in List and Archive', async ({ page, lif, app }) => {
  await lif.graphql(`mutation { archiveItem(id: "${await lif.create('demo-old', { status: 'completed' })}") }`);
  const all = page.getByRole('menuitemcheckbox', { name: 'All', exact: true });
  // The last one has no rows to come back to: a search that matches nothing.
  for (const [url, row] of [['/items', 'demo-alpha'], ['/archive', 'demo-old'], ['/items?q=zzzz&x.status=todo', null]] as const) {
    await app.goto(url);
    await head(page, 'Status').click();
    await page.getByRole('menuitem', { name: /^Filter/ }).click();
    if (row) {
      await expect(all).toBeChecked();
      await all.click();
    }
    await expect(all).not.toBeChecked();
    await all.click();
    await expect(all).toBeChecked();
    if (row) await expect(page.getByText(row, { exact: true })).toBeAttached();
    else await expect(page.getByTestId('found-nothing')).toBeAttached();
    await expect(all).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    if (row) await expect(head(page, 'Status')).toBeFocused();
    else await expect(page.getByRole('searchbox')).toBeFocused();
  }
});

test('Type and Blocked stay readable with the filter dot, the arrow and the sort number, and take no room from the title', async ({ page, app }) => {
  const cut = () =>
    page
      .locator(':is(th, [role="columnheader"]) *')
      .evaluateAll((all) => all.filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth && getComputedStyle(el).overflowX !== 'visible').map((el) => el.textContent));
  const list = ['/items?sort=type&f.type=task', '/items?sort=blocked&blocked=1', '/items?sort=type&sort=blocked&f.type=task&blocked=1'];
  const roadmap = '/items?view=roadmap&sort=status&sort=blocked&f.status=todo&f.status=in-progress&blocked=1';
  for (const width of [860, 1060, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of [...list, roadmap]) {
      await app.goto(url);
      await expect(head(page, 'Title')).toBeVisible();
      await expect(head(page, url === roadmap ? 'Blocked' : url === list[0] ? 'Type' : 'Blocked')).toHaveAccessibleName(/sorted ascending.*filtered|filtered.*sorted/);
      // The head names are cut by nothing, the page and the table do not scroll sideways, and the title keeps its room.
      expect(await cut(), `${width} ${url}`).toEqual([]);
      const table = page.locator('main :is([role="grid"], [role="treegrid"])');
      expect(await table.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth), `${width} ${url}`).toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} ${url}`).toBeLessThanOrEqual(0);
      const title = await head(page, 'Title').evaluate((button) => button.closest('th, [role="columnheader"]')!.getBoundingClientRect().width);
      // The Roadmap keeps the title room it had beside its Progress columns.
      if (width < 1280) expect(title, `${width} ${url}`).toBeGreaterThanOrEqual(url === roadmap ? 83 : 109);
      // In a narrow tree the arrow stands in the place of the glyph, and each head keeps to itself.
      if (url === roadmap) {
        for (const name of ['Status', 'Blocked']) expect(await head(page, name).evaluate((button) => button.scrollWidth - button.clientWidth), `${width} ${name}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

test('Roadmap over finished work: "All" on keeps the head menu open, and the "done" note comes once it closes', async ({ page, lif, app }) => {
  for (const { id } of JSON.parse(lif.run(['list', '--json']))) lif.run(['update', id, '-s', 'completed']);
  await app.goto('/items?view=roadmap&hidedone=1&x.status=todo');
  await head(page, 'Status').click();
  await page.getByRole('menuitem', { name: /^Filter/ }).click();
  const all = page.getByRole('menuitemcheckbox', { name: 'All', exact: true });
  await all.click();
  await expect(all).toBeChecked();
  await expect(page.getByTestId('roadmap-done')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('roadmap-done')).toBeVisible();
});
