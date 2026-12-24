import { test, expect } from './app';

// Checked rows of the items table: the boxes (on hover, on keyboard focus and on every row once one is checked), the bar that counts
// them and what a click does meanwhile. Not on a phone: it has no box and no bar.

const TITLES = ['Bulk Alpha', 'Bulk Bravo', 'Bulk Charlie', 'Bulk Delta'];

test.describe('checked rows', () => {
  test.beforeEach(async ({ lif, app }) => {
    for (const title of TITLES) await lif.create(title, { status: 'todo' });
    await app.goto('/items');
    await expect(app.items.row('Bulk Alpha')).toBeVisible();
    await expect(app.bulk.bar()).toBeHidden();
  });

  test('a phone shows no checkbox and no bar', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone width only');
    await expect(app.page.getByRole('checkbox')).toHaveCount(0);
    await expect(app.bulk.bar()).toBeHidden();
  });

  test('a box shows on hover and on keyboard focus, and every box once one is checked', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await expect.poll(() => app.bulk.boxOpacity('Bulk Alpha')).toBe('0');
    await app.items.row('Bulk Alpha').hover();
    await expect.poll(() => app.bulk.boxOpacity('Bulk Alpha')).toBe('1');
    expect(await app.bulk.boxOpacity('Bulk Bravo')).toBe('0');
    await app.items.row('Bulk Charlie').focus();
    await app.page.keyboard.press('ArrowDown');
    await expect.poll(() => app.bulk.boxOpacity('Bulk Delta')).toBe('1');
    await app.page.keyboard.press('Space');
    await expect(app.bulk.count()).toHaveText('1 selected');
    await expect.poll(() => app.bulk.boxOpacity('Bulk Bravo')).toBe('1');
  });

  test('one box, a Shift range, the header box and Clear; the bar names the count', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await expect(app.page.getByRole('checkbox', { name: /^Select Bulk/ })).toHaveCount(TITLES.length);
    await app.bulk.box('Bulk Alpha').check();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.bulk.box('Bulk Charlie').click({ modifiers: ['Shift'] });
    await expect(app.bulk.count()).toHaveText('3 selected');
    await expect(app.bulk.box('Bulk Bravo')).toBeChecked();
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('4 selected');
    await app.bulk.clear().click();
    await expect(app.bulk.bar()).toBeHidden();
    await expect(app.bulk.box('Bulk Alpha')).not.toBeChecked();
    // Clear went with the bar: the focus is in the list.
    await expect.poll(() => app.items.listHoldsFocus()).toBe(true);
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('4 selected');
  });

  test('a group box takes its group and shows a part of it; the header box takes folded items too', async ({ lif, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await lif.create('Draft one', { status: 'draft' });
    await expect(app.items.row('Draft one')).toBeVisible();
    await app.bulk.groupBox('todo').check();
    await expect(app.bulk.count()).toHaveText('4 selected');
    await app.bulk.box('Bulk Alpha').uncheck();
    await expect(app.bulk.groupBox('todo')).not.toBeChecked();
    expect(await app.bulk.groupBox('todo').evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
    await app.bulk.clear().click();
    // Fold the group, then take every item of the result.
    await app.items.sections().filter({ hasText: 'todo' }).getByRole('button').click();
    await expect(app.items.row('Bulk Alpha')).toHaveCount(0);
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('5 selected');
    await app.bulk.headerBox().click();
    await expect(app.bulk.bar()).toBeHidden();
  });

  test('the header box takes rows outside the rendered window', async ({ lif, app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    for (let n = 0; n < 40; n++) await lif.create(`Many ${String(n).padStart(2, '0')}`, { status: 'todo' });
    await expect(app.items.sections().filter({ hasText: 'todo' })).toContainText('44');
    expect(await app.page.getByRole('checkbox', { name: /^Select Many/ }).count()).toBeLessThan(40);
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('44 selected');
  });

  test('a checked row that leaves the view is unchecked and stays so when it returns', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await app.bulk.box('Bulk Alpha').check();
    await app.bulk.box('Bulk Bravo').check();
    await expect(app.bulk.count()).toHaveText('2 selected');
    await app.page.getByRole('button', { name: 'Search items' }).click();
    await app.page.getByRole('searchbox').fill('Bravo');
    await expect(app.items.row('Bulk Alpha')).toBeHidden();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.page.getByRole('searchbox').fill('');
    await expect(app.items.row('Bulk Alpha')).toBeVisible();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await expect(app.bulk.box('Bulk Alpha')).not.toBeChecked();
    await expect(app.bulk.box('Bulk Bravo')).toBeChecked();
  });

  test('without checked rows a click opens the drawer; with checked rows it toggles the row, Enter and Open open the drawer', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await app.items.row('Bulk Delta').click();
    await expect(app.items.drawerTitle('Bulk Delta')).toBeVisible();
    await app.bulk.box('Bulk Alpha').check();
    await app.items.row('Bulk Bravo').click();
    await expect(app.bulk.count()).toHaveText('2 selected');
    await expect(app.bulk.box('Bulk Bravo')).toBeChecked();
    await expect(app.items.drawerTitle('Bulk Delta')).toBeVisible();
    await app.items.row('Bulk Bravo').click();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.items.row('Bulk Charlie').focus();
    await app.page.keyboard.press('Enter');
    await expect(app.items.drawerTitle('Bulk Charlie')).toBeVisible();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.items.rowMenu('Bulk Bravo').click();
    await app.items.menuEntry('Open').click();
    await expect(app.items.drawerTitle('Bulk Bravo')).toBeVisible();
  });

  test('Escape on a row clears the checked rows and leaves the open drawer', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await app.items.row('Bulk Delta').click();
    await expect(app.items.drawerTitle('Bulk Delta')).toBeVisible();
    await app.bulk.box('Bulk Alpha').check();
    await app.items.row('Bulk Alpha').focus();
    await app.page.keyboard.press('Escape');
    await expect(app.bulk.bar()).toBeHidden();
    await expect(app.items.drawerTitle('Bulk Delta')).toBeVisible();
  });

  test('the Roadmap view has no box and no bar; the checks are gone when the list returns', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await app.bulk.box('Bulk Alpha').check();
    await app.items.switchView('Roadmap');
    await expect(app.roadmap.grid()).toBeVisible();
    await expect(app.page.getByRole('checkbox')).toHaveCount(0);
    await expect(app.bulk.bar()).toBeHidden();
    await app.items.switchView('List');
    await expect(app.bulk.box('Bulk Alpha')).not.toBeChecked();
  });
});
