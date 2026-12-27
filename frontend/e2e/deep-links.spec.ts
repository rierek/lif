import type { Page } from '@playwright/test';
import { test as lifTest, expect } from './fixtures';
import { App } from './pages';
import { PREFIX, startStrippingProxy } from './proxy';

/** `app.base` is the address of lif-serve behind the proxy: http://127.0.0.1:<port>/lif */
const test = lifTest.extend<{ app: App }>({
  app: async ({ lif, page }, use) => {
    const proxy = await startStrippingProxy(Number(new URL(lif.baseURL).port));
    await use(new App(page, `http://127.0.0.1:${proxy.port}${PREFIX}`));
    await proxy.close();
  }
});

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
  test('depth 0: a reload at /items shows the list; the app root redirects there', async ({ page, lif, app }) => {
    await lif.create('Depth Zero', { status: 'todo', type: 'task' });
    const { bad, seen } = watchRequests(page);

    await app.goto('/items');
    await page.reload();
    await expect(app.items.row(/Depth Zero/)).toBeVisible();
    expect(seen.some((u) => u.includes(`${PREFIX}/assets/`))).toBe(true);

    await app.goto('/');
    await expect(page).toHaveURL(app.url('/start'));
    expect(bad).toEqual([]);
  });

  test('a reload at /items?item=<id> shows the list with the drawer open', async ({ page, lif, app }) => {
    const id = await lif.create('Depth One', { status: 'todo', type: 'task' });
    const { bad } = watchRequests(page);

    await app.goto(`/items?item=${id}`);
    await page.reload({ waitUntil: 'networkidle' });

    await expect(page).toHaveURL(app.url(`/items?item=${id}`));
    await expect(app.items.drawerTitle('Depth One')).toBeVisible();
    await expect(page.getByRole('dialog').getByTestId('status').first()).toHaveAccessibleName('todo');
    await expect(app.items.domRow('Depth One')).toBeVisible();
    expect(bad).toEqual([]);
  });

  test('the browser keeps the hashed files and asks again for the page', async ({ page, app }) => {
    const caching = new Map<string, string | undefined>();
    page.on('response', (res) => caching.set(new URL(res.url()).pathname, res.headers()['cache-control']));
    await app.goto('/items');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const assets = [...caching].filter(([path]) => path.startsWith(`${PREFIX}/assets/`));
    expect(assets.length).toBeGreaterThan(0);
    for (const [path, value] of assets) expect(value, path).toBe('private, max-age=31536000, immutable');
    expect(caching.get(`${PREFIX}/items`)).toBe('no-cache');

    const gone = await page.request.get(app.url('/assets/index-00000000.js'));
    expect([gone.status(), gone.headers()['cache-control']]).toEqual([404, 'no-store']);
  });

  test('selecting a row opens the drawer under the prefix', async ({ page, lif, app }) => {
    const id = await lif.create('Row Title', { status: 'todo', type: 'task' });
    await app.goto('/items');
    await app.items.select(/Row Title/);
    await expect(app.items.drawerTitle('Row Title')).toBeVisible();
    await expect(page).toHaveURL(app.url(`/items?item=${id}`));
  });

  test('the app links to no terminal, attachment or agent route', async ({ lif, app }) => {
    const id = await lif.create('No Agent', { status: 'todo', type: 'task' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.details()).toBeVisible();
    expect((await app.shell.hrefs()).filter((h) => /terminal|attachment|agent/i.test(h))).toEqual([]);
  });
});
