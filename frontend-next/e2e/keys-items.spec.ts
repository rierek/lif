import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { ItemToolbarPage, metaOf } from './pages';

// The keys of an item and of the lists (beans-zdrg, beans-ain0): each test is one criterion of the contract.

const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const step = (page: Page, label: string) => page.getByRole('combobox', { name: `Find an item or action: ${label}` });
const row = (page: Page, title: string) => page.getByRole('row', { name: new RegExp(title) });
const help = (page: Page) => page.getByRole('dialog', { name: 'Legend and keys' });
const settings = (page: Page) => page.getByRole('button', { name: 'App settings' });
const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest('tr, [role="row"]')?.textContent ?? document.activeElement?.tagName);

test.describe('keys of an item', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desktop only');
  });

  test('1: s t p a g open the palette at that step for the focused row; Escape closes it and returns the focus', async ({ page, lif, app }) => {
    await lif.create('demo-alpha', { type: 'task' });
    await app.goto('/items');
    for (const [key, label] of [['s', 'Set status'], ['t', 'Set type'], ['p', 'Set priority'], ['a', 'Move to parent'], ['g', 'Edit tags']]) {
      await row(page, 'demo-alpha').focus();
      await page.keyboard.press(key!);
      await expect(step(page, label!)).toBeVisible();
      await expect(palette(page)).toContainText('demo-alpha');
      await page.keyboard.press('Escape');
      await expect(palette(page)).toBeHidden();
      await expect(row(page, 'demo-alpha')).toBeFocused();
    }
  });

  test('1: with checked rows the step is for all of them', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta');
    await app.goto('/items');
    await page.getByRole('checkbox', { name: 'Select demo-alpha' }).check();
    await page.getByRole('checkbox', { name: 'Select demo-beta' }).check();
    await row(page, 'demo-beta').focus();
    await page.keyboard.press('p');
    await expect(step(page, 'Set priority')).toBeVisible();
    await expect(palette(page)).toContainText('2 selected items');
  });

  test('2: e opens the edit form of the focused row', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await app.goto('/items');
    await row(page, 'demo-alpha').focus();
    await page.keyboard.press('e');
    await expect(page.getByRole('form', { name: 'Edit item' })).toBeVisible();
  });

  test('3: a key that cannot act opens the palette at its first page with the reason', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta');
    const old = await lif.create('demo-old', { status: 'completed' });
    await lif.graphql(`mutation { archiveItem(id: "${old}") }`);
    await app.goto('/items');
    await expect(row(page, 'demo-alpha')).toBeVisible();
    // No target.
    await page.keyboard.press('s');
    await expect(palette(page)).toContainText('Open an item or put the focus on a row');
    await expect(step(page, 'Set status')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    // Several rows for e.
    await page.getByRole('checkbox', { name: 'Select demo-alpha' }).check();
    await page.getByRole('checkbox', { name: 'Select demo-beta' }).check();
    await row(page, 'demo-beta').focus();
    await page.keyboard.press('e');
    await expect(palette(page)).toContainText('Other actions work on one item at a time.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('form', { name: 'Edit item' })).toHaveCount(0);
    // An archived item.
    await app.goto('/archive');
    await row(page, 'demo-old').focus();
    await page.keyboard.press('s');
    await expect(palette(page)).toContainText('This item is archived');
    await expect(step(page, 'Set status')).toHaveCount(0);
  });

  test('4 and 5: / goes to the search field of the list, Enter from it to the first row', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await app.goto('/items');
    const search = new ItemToolbarPage(page).search();
    for (const url of ['/items', '/items?view=roadmap', '/items?view=board', '/archive']) {
      await app.goto(url);
      await expect(page.getByRole('button', { name: 'Search this list' }).or(search).first()).toBeVisible();
      await page.keyboard.press('/');
      await expect(search).toBeFocused();
    }
    await app.goto('/items');
    await page.keyboard.press('/');
    await search.pressSequentially('demo-alpha');
    await expect(row(page, 'demo-alpha')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(row(page, 'demo-alpha')).toBeFocused();
  });

  test('4: / opens the palette where the page has no search field, and under the bulk bar', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    for (const url of ['/start', '/problems', '/trash']) {
      await app.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.keyboard.press('/');
      await expect(palette(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(palette(page)).toBeHidden();
    }
    await app.goto('/items');
    await page.getByRole('checkbox', { name: 'Select demo-alpha' }).check();
    await expect(page.getByTestId('bulk-bar')).toBeVisible();
    await row(page, 'demo-alpha').focus();
    await page.keyboard.press('/');
    await expect(palette(page)).toBeVisible();
  });

  test('6: u takes back the change of a row and of the bulk bar; the focus stays on the row', async ({ page, lif, app }) => {
    const alpha = await lif.create('demo-alpha');
    await lif.create('demo-beta');
    const meta = metaOf(lif, alpha);
    await app.goto('/items');
    await row(page, 'demo-alpha').focus();
    await page.keyboard.press('s');
    await step(page, 'Set status').fill('in-progress');
    await page.keyboard.press('Enter');
    await expect.poll(meta).toContain('status: in-progress');
    await expect(page.locator('[data-undo]')).toContainText('Undo');
    await expect(row(page, 'demo-alpha')).toBeFocused();
    await page.keyboard.press('u');
    await expect.poll(meta).toContain('status: todo');
    await expect(row(page, 'demo-alpha')).toContainText('todo');
    await expect(row(page, 'demo-alpha')).toBeFocused();

    await page.getByRole('checkbox', { name: 'Select demo-alpha' }).check();
    await page.getByRole('checkbox', { name: 'Select demo-beta' }).check();
    await row(page, 'demo-alpha').focus();
    await page.keyboard.press('s');
    await step(page, 'Set status').fill('in-progress');
    await expect(palette(page).getByRole('option', { name: /in-progress/ })).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect.poll(meta).toContain('status: in-progress');
    await expect(page.getByTestId('bulk-undo')).toBeVisible();
    await row(page, 'demo-alpha').focus();
    await page.keyboard.press('u');
    await expect.poll(meta).toContain('status: todo');
    await expect(row(page, 'demo-alpha')).toBeFocused();
  });

  test('7: L and M change the view and keep the search', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta');
    await app.goto('/items?q=alpha');
    await expect(row(page, 'demo-alpha')).toBeVisible();
    await page.keyboard.press('M');
    await expect(page.getByRole('treegrid', { name: 'Roadmap' })).toBeVisible();
    await expect(page).toHaveURL(/q=alpha/);
    await expect(page.locator('[role="treegrid"] [role="row"]:focus')).toBeVisible();
    await page.keyboard.press('L');
    await expect(page.getByRole('grid', { name: 'Items' })).toBeVisible();
    await expect(page).toHaveURL(/q=alpha/);
    await expect(row(page, 'demo-beta')).toHaveCount(0);
    await app.goto('/trash');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('M');
    await expect(page.getByRole('treegrid', { name: 'Roadmap' })).toBeVisible();
  });

  test('8: with single keys off no letter acts and no hint shows one; the choice survives a reload', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta');
    await app.goto('/items');
    await expect(row(page, 'demo-alpha')).toBeVisible();
    await settings(page).click();
    await page.getByRole('menuitemcheckbox', { name: 'Single-key shortcuts' }).click();
    await page.keyboard.press('Escape');
    await page.reload();
    await row(page, 'demo-alpha').focus();
    const before = await focused(page);
    for (const key of ['n', 's', 'e', '/', '?', ':', 'u', 'R', 'M', 'y', 'i', 'k', '1']) await page.keyboard.press(key);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('form')).toHaveCount(0);
    await expect(page).toHaveURL(/\/items$/);
    expect(await focused(page)).toBe(before);
    // Arrows and Mod keys stay.
    await page.keyboard.press('ArrowDown');
    expect(await focused(page)).not.toBe(before);
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette(page)).toBeVisible();
    await expect(palette(page).locator('kbd[data-single-key]:visible')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await row(page, 'demo-alpha').getByRole('button', { name: /actions/i }).click();
    await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
    await expect(page.locator('kbd[data-single-key]:visible')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New item' })).not.toHaveAttribute('aria-keyshortcuts');
  });

  test('9: the help opens from App settings on every page, keys before the legend, and gives the focus back', async ({ page, app }) => {
    for (const url of ['/start', '/items?view=board', '/archive', '/problems', '/trash']) {
      await app.goto(url);
      await settings(page).click();
      await page.getByRole('menuitem', { name: 'Keys and legend' }).click();
      await expect(help(page)).toBeVisible();
      const headings = await help(page).getByRole('heading', { level: 3 }).or(help(page).getByRole('heading', { level: 2 })).allTextContents();
      expect(headings.indexOf('Keys everywhere')).toBeGreaterThanOrEqual(0);
      expect(headings.indexOf('Keys everywhere')).toBeLessThan(headings.indexOf('Type, the icon before a title'));
      if (url.includes('board')) expect(headings.indexOf('Keys of the Board')).toBeLessThan(headings.indexOf('Type, the icon before a title'));
      await page.keyboard.press('Escape');
      await expect(help(page)).toBeHidden();
      await expect(settings(page)).toBeFocused();
    }
  });

  test('10a: i k j l move as the arrows in the list, Start, the Roadmap, the Board, Waves and the Archive; h does nothing', async ({ page, lif, app }) => {
    const epic = await lif.create('demo-epic', { type: 'epic', status: 'in-progress' });
    await lif.create('demo-one', { parent: epic, status: 'in-progress' });
    const two = await lif.create('demo-two', { parent: epic, status: 'in-progress' });
    const old = await lif.create('demo-old', { status: 'completed' });
    const older = await lif.create('demo-older', { status: 'completed' });
    for (const id of [old, older]) await lif.graphql(`mutation { archiveItem(id: "${id}") }`);
    const id = () => page.evaluate(() => document.activeElement?.closest('tr, [role="row"], [data-board-item], [data-wave-card]')?.textContent ?? '');
    const moves = async (first: ReturnType<Page['locator']>) => {
      await first.focus();
      const start = await id();
      await page.keyboard.press('h');
      expect(await id()).toBe(start);
      await page.keyboard.press('k');
      await expect.poll(id).not.toBe(start);
      await page.keyboard.press('i');
      await expect.poll(id).toBe(start);
    };
    for (const [url, rows] of [['/items', 'main tbody tr[aria-rowindex]'], ['/archive', 'main tbody tr[aria-rowindex]'], ['/start', '[data-start-view] [role="row"]']]) {
      await app.goto(url!);
      await expect(page.locator(rows!).nth(1)).toBeVisible();
      await moves(page.locator(rows!).first());
    }
    // The Roadmap: l unfolds as the right arrow, j folds as the left one.
    await app.goto('/items?view=roadmap');
    const tree = page.locator('[role="treegrid"] [data-key]');
    await tree.first().focus();
    await page.keyboard.press('l');
    await expect(tree.first()).toHaveAttribute('aria-expanded', 'true');
    await moves(tree.first());
    await tree.first().focus();
    await page.keyboard.press('j');
    await expect(tree.first()).toHaveAttribute('aria-expanded', 'false');

    await app.goto('/items?view=board');
    const cards = page.getByRole('region', { name: 'Board' }).getByRole('button', { name: /^demo-(one|two), / });
    await expect(cards).toHaveCount(2);
    await moves(cards.first());

    await app.goto(`/items?view=waves&scope=${epic}`);
    await expect(page.locator(`[data-wave-card="${two}"]`)).toBeVisible();
    await moves(page.locator('[data-wave-card][tabindex="0"]'));
  });
});

test('10: in the Roadmap at 390 px the focused row stands fully above the bottom bar', async ({ page, lif, app }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  lif.writeItems(30);
  await lif.waitCount(30);
  await page.setViewportSize({ width: 390, height: 844 });
  await app.goto('/items?view=roadmap');
  const rows = page.locator('[role="treegrid"] [data-key]');
  await rows.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(rows.nth(20)).toBeAttached();
  const bar = page.getByTestId('bottom-navigation');
  for (let n = 0; n < 24; n++) {
    await page.keyboard.press('ArrowDown');
    const bottom = await page.locator(':focus').evaluate((element) => element.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual((await bar.boundingBox())!.y);
  }
});

test('7: "Show as roadmap" and M from the Board leave the focus on a row, not on the page', async ({ page, lif, app }, testInfo) => {
  test.skip(testInfo.project.name !== 'desk', 'desktop only');
  await lif.create('demo-alpha');
  await app.goto('/items?view=board');
  const card = page.getByRole('region', { name: 'Board' }).getByRole('button', { name: /^demo-alpha, / });
  const row = page.locator('[role="treegrid"] [role="row"]:focus');
  await card.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await palette(page).getByRole('option', { name: 'Show as roadmap' }).click();
  await expect(row).toBeVisible();
  await app.goto('/items?view=board');
  await card.focus();
  await page.keyboard.press('M');
  await expect(row).toBeVisible();
  // It stays there.
  await page.waitForTimeout(500);
  await expect(row).toBeVisible();
});
