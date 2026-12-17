import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const titles = (page: Page) => page.locator('tbody tr:not(:has([data-testid="section"])) td:nth-child(5)').allTextContents();
const count = (page: Page) => page.getByTestId('count');

async function seed(lif: { create: (title: string, opts?: { status?: string; priority?: string }) => Promise<string> }) {
  await lif.create('Bravo', { status: 'todo', priority: 'low' });
  await lif.create('alpha', { status: 'todo', priority: 'critical' });
  await lif.create('Charlie', { status: 'draft', priority: 'high' });
}

test.describe('sort and the URL', () => {
  test('a sort key and direction order the rows and go into the URL', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(count(page)).toHaveText('3 items');

    await page.getByTestId('sort').selectOption('title');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual(['title']);

    await page.getByTestId('sort-direction').click();
    await expect.poll(() => titles(page)).toEqual(['Charlie', 'Bravo', 'alpha']);
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual(['-title']);

    await page.getByTestId('sort').selectOption('priority');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Charlie', 'Bravo']);
    // No sections while a sort is on.
    await expect(page.getByTestId('section')).toHaveCount(0);
  });

  test('relevance is a key only while a search is on', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByTestId('sort').locator('option[value="relevance"]')).toHaveCount(0);
    await page.getByTestId('search').fill('alpha');
    await expect(page.getByTestId('sort')).toHaveValue('relevance');
    await expect(page.getByTestId('sort').locator('option[value="relevance"]')).toHaveCount(1);
  });

  test('a new tab opens the same view: same rows, same order', async ({ page, lif, context }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await page.getByTestId('facet-status').click();
    await page.getByTestId('facet-status-include-todo').click();
    await page.keyboard.press('Escape');
    await page.getByTestId('sort').selectOption('title');
    await page.getByTestId('sort-direction').click();
    await expect.poll(() => titles(page)).toEqual(['Bravo', 'alpha']);

    const other = await context.newPage();
    await other.goto(page.url());
    await expect(count(other)).toHaveText('2 of 3');
    await expect.poll(() => titles(other)).toEqual(await titles(page));
    expect(await titles(other)).toEqual(['Bravo', 'alpha']);
    await expect(other.getByTestId('sort')).toHaveValue('title');
    await expect(other.getByTestId('sort-direction')).toHaveAttribute('data-desc', 'true');
  });

  test('Back restores the previous view', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await page.getByTestId('sort').selectOption('title');
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    await page.getByTestId('facet-status').click();
    await page.getByTestId('facet-status-include-draft').click();
    await page.keyboard.press('Escape');
    await expect.poll(() => titles(page)).toEqual(['Charlie']);

    await page.goBack();
    await expect.poll(() => titles(page)).toEqual(['alpha', 'Bravo', 'Charlie']);
    await expect(page.getByTestId('sort')).toHaveValue('title');
    await page.goBack();
    await expect(page.getByTestId('sort')).toHaveValue('');
    await expect(page.getByTestId('section').first()).toBeVisible();
  });

  test('an invalid parameter falls back to the default and the view does not crash', async ({ page, lif }) => {
    await seed(lif);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${lif.baseURL}/items?mode=nope&blocked=maybe&sort=-&sort=nonsense&scope=missing-id&f.nofield=x`);
    await expect(page.getByTestId('count')).toBeVisible();
    await expect(page.getByTestId('sort')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
