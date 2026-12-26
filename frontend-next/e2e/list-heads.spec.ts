import type { Page } from '@playwright/test';
import { expect, test } from './app';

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
  for (const title of ['Title', 'Id', 'Status', 'Blocked', 'Progress']) await expect(head(page, title).locator('svg.lucide-chevron-down')).toBeVisible();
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
