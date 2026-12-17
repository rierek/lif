import type { Page } from '@playwright/test';
import { test as lifTest, expect } from './fixtures';
import { PREFIX, startStrippingProxy } from './proxy';

/** `base` is the address of lif-serve behind the proxy: http://127.0.0.1:<port>/lif */
const test = lifTest.extend<{ base: string }>({
  base: async ({ lif }, use) => {
    const proxy = await startStrippingProxy(Number(new URL(lif.baseURL).port));
    await use(`http://127.0.0.1:${proxy.port}${PREFIX}`);
    await proxy.close();
  }
});

const drawerTitle = (page: Page, title: string) => page.getByRole('dialog').getByText(title, { exact: true });

/** Collects every response of 400 or more and every failed request. */
function watchRequests(page: Page) {
  const bad: string[] = [];
  const seen: string[] = [];
  page.on('response', (res) => {
    seen.push(res.url());
    if (res.status() >= 400) bad.push(`${res.status()} ${res.url()}`);
  });
  page.on('requestfailed', (req) => bad.push(`failed ${req.url()}`));
  return { bad, seen };
}

test.describe('deep links behind a stripping proxy under /lif', () => {
  test('depth 0: a reload at /items shows the list; the app root redirects there', async ({ page, lif, base }) => {
    await lif.create('Depth Zero', { status: 'todo', type: 'task' });
    const { bad, seen } = watchRequests(page);

    await page.goto(`${base}/items`);
    await page.reload();
    await expect(page.getByRole('row', { name: /Depth Zero/ })).toBeVisible();
    expect(seen.some((u) => u.includes(`${PREFIX}/assets/`))).toBe(true);

    await page.goto(`${base}/`);
    await expect(page).toHaveURL(`${base}/items`);
    expect(bad).toEqual([]);
  });

  test('depth 1: a reload at /items/<id> shows the list with the drawer open', async ({ page, lif, base }) => {
    const id = await lif.create('Depth One', { status: 'todo', type: 'task' });
    const { bad } = watchRequests(page);

    await page.goto(`${base}/items/${id}`);
    await page.reload({ waitUntil: 'networkidle' });

    await expect(page).toHaveURL(`${base}/items/${id}`);
    await expect(drawerTitle(page, 'Depth One')).toBeVisible();
    // The modal drawer hides the list from the accessibility tree: match the DOM.
    await expect(page.locator('tbody tr', { hasText: 'Depth One' })).toBeVisible();
    expect(bad).toEqual([]);
  });

  test('depth 2: a reload at /items/<id>/details shows the detail pane', async ({ page, lif, base }) => {
    const id = await lif.create('Depth Two', { status: 'todo', type: 'task' });
    const { bad } = watchRequests(page);

    await page.goto(`${base}/items/${id}/details`);
    await page.reload({ waitUntil: 'networkidle' });

    await expect(page).toHaveURL(`${base}/items/${id}/details`);
    await expect(drawerTitle(page, 'Depth Two')).toBeVisible();
    await expect(page.getByTestId('details')).toContainText('todo');
    expect(bad).toEqual([]);
  });

  test('selecting a row opens the drawer under the prefix', async ({ page, lif, base }) => {
    const id = await lif.create('Row Title', { status: 'todo', type: 'task' });
    await page.goto(`${base}/items`);
    await page.getByRole('row', { name: /Row Title/ }).click();
    await expect(drawerTitle(page, 'Row Title')).toBeVisible();
    await expect(page).toHaveURL(`${base}/items/${id}`);
  });

  test('the app links to no terminal, attachment or agent route', async ({ page, lif, base }) => {
    const id = await lif.create('No Agent', { status: 'todo', type: 'task' });
    await page.goto(`${base}/items/${id}/details`);
    await expect(page.getByTestId('details')).toBeVisible();
    const hrefs = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.filter((h) => /terminal|attachment|agent/i.test(h))).toEqual([]);
  });
});
