import type { Locator, Page } from '@playwright/test';
import { test, expect } from './app';

// The proof of the convention Conventions/Toolbar (src/design/conventions/toolbar.mdx): the items page shows, in both views, the compact toolbar
// with its controls in one fixed order, one cog holds the columns and the view options, one reset clears everything.

/** The names of the controls of the bar row, in the order they stand (the chips and Clear all stand in the row below). */
const controls = (page: Page) =>
  page
    .locator('[data-slot="data-view-toolbar"] > div')
    .first()
    .locator('button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent ?? ''));

const COMMON = ['Search items', 'Filter', 'Sort', 'Blocked', 'Blocking'];

test.describe('the toolbar convention', () => {
  test('List: Search, Filter, Sort, the Blocked and Blocking pair, the view switch, the view settings cog, Help', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    expect(await controls(page)).toEqual([...COMMON, 'List', 'Roadmap', 'View settings', 'Help']);
  });

  test('Roadmap: the same order as List; only Help names the key `?`', async ({ page, lif, app }) => {
    await lif.create('Line', { type: 'milestone', status: 'in-progress' });
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.grid()).toBeVisible();
    expect(await controls(page)).toEqual([...COMMON, 'List', 'Roadmap', 'View settings', 'Help (?)']);
  });

  test('Help in the List view opens the plain legend: types, statuses and priorities, no tree keys', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await page.getByRole('button', { name: 'Help', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Legend', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('region', { name: 'Keys' })).toHaveCount(0);
    // The priorities are listed; deferred and low are arrow icons, not text symbols.
    const priorities = dialog.getByRole('region', { name: 'Priority, the symbol before a name' });
    await expect(priorities.getByText('deferred', { exact: true })).toBeVisible();
    await expect(priorities.locator('svg[data-glyph]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  });

  test('no page has a Columns button; the cog lists the columns in List and the options in Roadmap', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Columns' })).toHaveCount(0);
    await page.getByRole('button', { name: 'View settings' }).click();
    const columns = page.getByRole('group', { name: 'Columns' });
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Status' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Options' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await lif.create('Line', { type: 'milestone', status: 'in-progress' });
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.grid()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Columns' })).toHaveCount(0);
    await app.roadmap.settings().click();
    await expect(page.getByRole('group', { name: 'Columns' })).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Options' }).getByRole('menuitemcheckbox')).toHaveText(['Hide done', 'Fold completed runs', 'Progress']);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // Back in the List view the cog holds the columns again, and no options.
    await app.items.viewButton('List').click();
    await expect(app.items.table()).toBeVisible();
    await page.getByRole('button', { name: 'View settings' }).click();
    await expect(page.getByRole('group', { name: 'Columns' }).getByRole('menuitemcheckbox', { name: 'Status' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Options' })).toHaveCount(0);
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
