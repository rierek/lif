import { test, expect } from './app';

// Checked rows of the items table: the checkboxes, the bar that counts them and what a click does meanwhile (desk only; a phone has no checkbox).

const TITLES = ['Bulk Alpha', 'Bulk Bravo', 'Bulk Charlie', 'Bulk Delta'];

test.describe('checked rows', () => {
  test.beforeEach(async ({ lif, app }, testInfo) => {
    for (const title of TITLES) await lif.create(title, { status: 'todo' });
    await app.goto('/items');
    await expect(app.items.row('Bulk Alpha')).toBeVisible();
    if (testInfo.project.name === 'phone') return;
    await expect(app.bulk.bar()).toBeHidden();
  });

  test('a phone shows no checkbox and no bar', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone width only');
    await expect(app.page.getByRole('checkbox')).toHaveCount(0);
    await expect(app.bulk.bar()).toBeHidden();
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
    // The header box checks every row of the result; none are checked, so one click checks all.
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('4 selected');
  });

  test('a checked row that leaves the view is unchecked and stays so when it returns', async ({ app }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
    await app.bulk.box('Bulk Alpha').check();
    await app.bulk.box('Bulk Bravo').check();
    await expect(app.bulk.count()).toHaveText('2 selected');
    await app.page.getByRole('searchbox', { name: 'Search items' }).fill('Bravo');
    await expect(app.items.row('Bulk Alpha')).toBeHidden();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.page.getByRole('searchbox', { name: 'Search items' }).fill('');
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
    await app.items.row('Bulk Bravo').getByRole('button', { name: /actions/i }).click();
    await app.page.getByRole('menuitem', { name: 'Open' }).click();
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
});
