import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { ItemToolbarPage } from './pages';

const titles = (page: Page) => page.locator('tbody [data-testid="title"]').allTextContents();
const count = (page: Page) => find(page).count();

async function seed(lif: { create: (title: string, opts?: { status?: string; priority?: string }) => Promise<string> }) {
  await lif.create('Bravo', { status: 'todo', priority: 'low' });
  await lif.create('alpha', { status: 'todo', priority: 'critical' });
  await lif.create('Charlie', { status: 'draft', priority: 'high' });
}

const find = (page: Page) => new ItemToolbarPage(page);

test.describe('sort and the URL', () => {
  test('a sort key and direction order the rows and go into the URL', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('3 items');

    await find(page).sortBy('Title');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual(['title']);

    await find(page).sortBy('-Title');
    await expect.poll(() => titles(page)).toEqual(['Charlie', 'Bravo', 'alpha']);
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual(['-title']);

    await find(page).sortBy('Priority');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Charlie', 'Bravo']);
    // No sections while a sort is on.
    await expect(page.getByTestId('section')).toHaveCount(0);
  });

  test('a time key ascending is old to new, descending new to old', async ({ page, lif }) => {
    await lif.create('Old');
    // The files carry whole seconds.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await lif.create('New');
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('2 items');

    await find(page).sortBy('Updated');
    await expect.poll(() => titles(page)).toEqual(['Old', 'New']);
    await find(page).sortBy('-Updated');
    await expect.poll(() => titles(page)).toEqual(['New', 'Old']);
    await find(page).sortBy('Created');
    await expect.poll(() => titles(page)).toEqual(['Old', 'New']);
  });

  test('a search sets no sort key: relevance is the order until a key is set', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await (await find(page).openSearch()).fill('alpha');
    await expect(find(page).count()).toHaveText('1 of 3');
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: relevance');
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual([]);
  });

  test('with a search and a sort key the Sort menu names the key, not the best match', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items?q=a&sort=title`);
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: Title, 1 key');
    await find(page).sortButton().click();
    await expect(page.getByRole('dialog', { name: 'Sort' }).locator('[data-slot="sort-note"]')).toHaveText('Then by: ID');
  });

  test('the Sort menu lets the manual order win over a search, and names what breaks a Blocked tie in the Roadmap', async ({ page, lif }) => {
    await seed(lif);
    const note = page.getByRole('dialog', { name: 'Sort' }).locator('[data-slot="sort-note"]');
    await page.goto(`${lif.baseURL}/items?q=a&sort=order`);
    await find(page).sortButton().click();
    await expect(note).toHaveText('Default order: status, priority, type, title');
    await page.goto(`${lif.baseURL}/items?view=roadmap&sort=blocked`);
    await find(page).sortButton().click();
    await expect(note).toHaveText('Then by: status, priority, type, title');
  });

  test('the Sort button names the order and the Sort menu says the default order (beans-td3t)', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: default order');
    await find(page).sortButton().click();
    const note = page.getByRole('dialog', { name: 'Sort' }).locator('[data-slot="sort-note"]');
    await expect(note).toHaveText('Default order: status, priority, type, title');
    // The line stands above Add sort key.
    const [noteY, addY] = await Promise.all([note.boundingBox(), page.getByRole('button', { name: 'Add sort key' }).boundingBox()]);
    expect(noteY!.y).toBeLessThan(addY!.y);
    await find(page).close();
    await find(page).sortBy('Title');
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: Title, 1 key');
    await find(page).sortBy('Title', 'Updated');
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: Title, Updated, 2 keys');
  });

  test('a new tab opens the same view: same rows, same order', async ({ page, lif, context }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await find(page).openField('Status');
    await find(page).valueBox('draft').click();
    await find(page).close();
    await find(page).sortBy('Title');
    await find(page).sortBy('-Title');
    await expect.poll(() => titles(page)).toEqual(['Bravo', 'alpha']);

    const other = await context.newPage();
    await other.goto(page.url());
    await expect(count(other)).toHaveText('2 of 3');
    await expect.poll(() => titles(other)).toEqual(await titles(page));
    expect(await titles(other)).toEqual(['Bravo', 'alpha']);
    await expect(find(other).sortButton()).toHaveAccessibleName('Sort: Title, 1 key');
    expect(new URL(other.url()).searchParams.getAll('sort')).toEqual(['-title']);
  });

  test('Back restores the previous view', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await find(page).sortBy('Title');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    await find(page).openField('Status');
    await find(page).valueBox('todo').click();
    await find(page).close();
    await expect.poll(() => titles(page)).toEqual(['Charlie']);

    await page.goBack();
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: Title, 1 key');
    // Adding the sort key and choosing its field are two steps.
    await page.goBack();
    await page.goBack();
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: default order');
    await expect(page.getByTestId('section').first()).toBeVisible();
  });

  test('an invalid parameter falls back to the default and the view does not crash', async ({ page, lif }) => {
    await seed(lif);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${lif.baseURL}/items?mode=nope&blocked=maybe&sort=-&sort=nonsense&scope=missing-id&f.nofield=x`);
    await expect(find(page).count()).toBeVisible();
    await expect(find(page).sortButton()).toBeVisible();
    expect(errors).toEqual([]);
  });
});

// Criterion 16 (beans-6j62).
test('a saved view keeps its search places and counts what its list shows', async ({ page, lif }, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the counts stand in the sidebar');
  await lif.create('Phone holder');
  await lif.create('Cable', { tags: ['phone'] });
  await lif.create('Adapter', { extra: { device: 'phone' } });
  writeFileSync(join(lif.lifPath, 'views.yml'), 'views:\n  - id: tagged\n    name: "Tagged phone"\n    query: "q=phone&in=meta"\n');
  await page.goto(`${lif.baseURL}/items`);

  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Tagged phone, 2 items' }).click();
  await expect(count(page)).toHaveText('2 of 3');
  await expect.poll(async () => (await titles(page)).sort()).toEqual(['Adapter', 'Cable']);
  expect(new URL(page.url()).searchParams.getAll('in')).toEqual(['meta']);
  await expect(page.getByText('Changed', { exact: true })).toHaveCount(0);
});
