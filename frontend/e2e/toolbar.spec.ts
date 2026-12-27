import type { Locator, Page } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { test, expect } from './app';
import { onScreenKeyboard } from './keyboard';
import { closeColumns, openColumns, viewButton } from './pages';

// The proof of the convention Conventions/Toolbar (src/design/conventions/toolbar.mdx): the items page shows, in both views, the compact toolbar
// with its controls in one fixed order, the view button holds the views, the columns and the view options, there is no gear, one reset clears everything.

/** The names of the controls of the bar row, in the order they stand (the chips and Clear all stand in the row below). */
const controls = (page: Page) =>
  page
    .locator('[data-slot="data-view-toolbar"] > div')
    .first()
    .locator('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent ?? ''));

const COMMON = ['Search this list', 'Filter', 'Sort: default order', 'Ready'];

test.describe('the toolbar convention', () => {
  test('criterion 8: List has Search, Filter, Sort, Ready, the view button and Keys and legend, and no gear', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    expect(await controls(page)).toEqual([...COMMON, 'View: List', 'Keys and legend (?)']);
  });

  test('Roadmap: the same order as List', async ({ page, lif, app }) => {
    await lif.create('Line', { type: 'milestone', status: 'in-progress' });
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.grid()).toBeVisible();
    expect(await controls(page)).toEqual([...COMMON, 'View: Roadmap', 'Keys and legend (?)']);
  });

  test('Keys and legend in the List view opens the legend and every key', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await page.getByRole('button', { name: 'Keys and legend (?)' }).click();
    const dialog = page.getByRole('dialog', { name: 'Keys and legend' });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('region', { name: 'Keys of the Roadmap tree' })).toContainText('Move ten rows');
    // The priorities are listed; deferred and low are arrow icons, not text symbols.
    const priorities = dialog.getByRole('region', { name: 'Priority, the symbol before a name' });
    await expect(priorities.getByText('deferred', { exact: true })).toBeVisible();
    await expect(priorities.locator('svg[data-glyph]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Keys and legend (?)' })).toBeFocused();
  });

  test('criterion 8: each former setting is in the view button: columns in List, options in Roadmap and Board, columns in the Archive', async ({ page, lif, app }, testInfo) => {
    await lif.create('Line', { type: 'milestone', status: 'in-progress' });
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    await expect(page.getByRole('button', { name: /View settings|^Columns$/ })).toHaveCount(0);
    await openColumns(page);
    await expect(page.getByRole('menuitemcheckbox')).toHaveText(['Type', /^Title/, 'ID', 'Status', 'Blocked', 'Priority', 'Tags']);
    await closeColumns(page);

    await app.goto('/items?view=roadmap');
    await viewButton(page).click();
    await expect(page.getByRole('menuitem', { name: /^Columns/ })).toHaveCount(0);
    // A phone's Roadmap has no progress columns, so it is not offered the setting.
    await expect(page.getByRole('menuitemcheckbox')).toHaveText(['Hide done', 'Fold completed runs', ...(testInfo.project.name === 'phone' ? [] : ['Progress'])]);
    await page.keyboard.press('Escape');

    await app.goto('/items?view=board');
    await viewButton(page).click();
    await expect(page.getByRole('menuitem', { name: /^Columns/ })).toHaveText('Columns5 of 5');
    await expect(page.getByRole('menuitemcheckbox', { name: 'Show containers' })).not.toBeChecked();
    await page.keyboard.press('Escape');

    await app.goto('/archive');
    await page.getByRole('button', { name: 'Columns', exact: true }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: 'Status' })).toBeVisible();
  });

  test('criterion 8: by keyboard, the view button opens the columns, and "Reset columns" brings back the default', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desktop only');
    await lif.create('Alpha');
    await app.goto('/items?view=board&hidecol=draft&statusorder=todo&statusorder=draft');
    await viewButton(page).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: /^Columns/ }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menuitemcheckbox', { name: 'draft' })).not.toBeChecked();
    await page.getByRole('menuitem', { name: 'Reset columns' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemcheckbox', { name: 'draft' })).toBeChecked();
    await expect(page.getByRole('menuitem', { name: 'Reset columns' })).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).search).toBe('?view=board');
  });

  test('"5 of 7 columns" shows in List while a person has hidden a column, and opens the checks', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desktop only');
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    await expect(page.getByRole('button', { name: /^\d+ of \d+ columns$/ })).toHaveCount(0);
    await openColumns(page);
    await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
    await closeColumns(page);
    // By mouse, keys and "Reset columns": with every column back the button stays while its menu is open, then the view button has the focus.
    const count = page.locator('button', { hasText: / columns$/ });
    await page.getByRole('button', { name: '5 of 7 columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
    await expect(count).toHaveText('6 of 7 columns');
    await page.keyboard.press('Escape');
    await expect(count).toHaveCount(0);
    await expect(viewButton(page)).toBeFocused();
    for (const back of [page.getByRole('menuitemcheckbox', { name: 'Priority' }), page.getByRole('menuitem', { name: 'Reset columns' })]) {
      await openColumns(page);
      await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click();
      await closeColumns(page);
      await count.focus();
      await page.keyboard.press('Enter');
      // The opened menu puts the focus on its first entry: only then it stays where the test puts it.
      await expect(page.getByRole('menuitemcheckbox').first()).toBeFocused();
      await back.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toHaveCount(1);
      await expect(count).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(count).toHaveCount(0);
      await expect(viewButton(page)).toBeFocused();
    }
  });

  test('one reset clears the search, the filters and the scope, on the toolbar and in FoundNothing', async ({ page, lif, app }) => {
    const epic = await lif.create('The epic', { type: 'epic' });
    await lif.create('Child task', { parent: epic });
    await lif.create('Stray task');
    await app.goto(`/items?scope=${epic}&blocked=1`);
    await expect(app.items.row(/Child task/)).toBeHidden();
    await expect(page.getByTestId('scope')).toContainText('The epic');

    // The toolbar: the reset takes the scope too.
    await page.locator('[data-slot="data-view-toolbar"]').getByRole('button', { name: 'Clear all' }).click();
    await expect(page.getByTestId('scope')).toHaveCount(0);
    await expect(app.items.row(/Stray task/)).toBeVisible();
    expect(new URL(page.url()).search).toBe('');

    // FoundNothing: same reset, same name.
    await app.goto(`/items?scope=${epic}&blocked=1`);
    await expect(page.getByTestId('found-nothing')).toBeVisible();
    await expect(page.getByTestId('found-nothing-clear-filters')).toHaveText('Clear all');
    await page.getByTestId('found-nothing-clear-filters').click();
    await expect(page.getByTestId('scope')).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('');
  });

  test('the scope chip and the filter chips share one style', async ({ page, lif, app }) => {
    const epic = await lif.create('The epic', { type: 'epic', status: 'todo' });
    await lif.create('Child task', { parent: epic, status: 'todo' });
    await app.goto(`/items?scope=${epic}&f.status=todo`);
    const style = (loc: Locator) =>
      loc.evaluate((el) => {
        const css = getComputedStyle(el);
        return [css.borderTopWidth, css.borderTopColor, css.backgroundColor, css.borderRadius, css.paddingLeft].join(' ');
      });
    const filter = page.locator('[data-slot="chip"]').first();
    await expect(filter).toBeVisible();
    expect(await style(page.getByTestId('scope'))).toBe(await style(filter));
  });
});

test.describe('the filter popover under a finger', () => {
  test.use({ viewport: SIZES.phone, hasTouch: true });

  test('opens no keyboard: the focus is on the popover, not on its search field, also in the values of a field', async ({ page, lif, app }) => {
    await lif.create('Some item');
    await app.goto('/items');
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const popup = page.getByRole('dialog', { name: 'Filter' });
    await expect(popup).toBeFocused();
    await popup.getByRole('button', { name: 'Status' }).click();
    const values = page.getByRole('dialog', { name: 'Status' });
    await expect(values.getByRole('searchbox')).toBeVisible();
    await expect(values.getByRole('searchbox')).not.toBeFocused();
  });

  test('with the keyboard up the sheet stays above it, its search field does not move, and a notice does not push it off the screen', async ({ page, lif, app }) => {
    const keyboard = await onScreenKeyboard(page);
    await lif.create('Some item', { tags: ['web-ui'] });
    await app.goto('/items');
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const popup = page.getByRole('dialog', { name: 'Filter' });
    const field = popup.getByRole('searchbox');
    await field.click();
    const seen = await keyboard(340);
    await expect.poll(async () => { const at = (await field.boundingBox())!; return at.y + at.height; }).toBeLessThanOrEqual(seen.bottom);
    const before = (await field.boundingBox())!.y;
    expect(before).toBeGreaterThanOrEqual(seen.top);
    await field.fill('stat');
    const found = popup.getByRole('button', { name: 'Status' });
    await expect(popup.getByRole('button', { name: 'Priority' })).toHaveCount(0);
    const at = (await found.boundingBox())!;
    expect(at.y + at.height).toBeLessThanOrEqual(seen.bottom);
    expect((await field.boundingBox())!.y).toBe(before);
    const sheet = (await popup.boundingBox())!;
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(seen.bottom);

    // The notice area covers a part of the screen: the sheet ends above it and starts on the screen.
    await keyboard(0);
    await field.fill('');
    await page.evaluate(() => document.documentElement.style.setProperty('--notices-cover', '400px'));
    await expect.poll(async () => (await popup.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  });
});
