import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures';
import { ItemToolbarPage } from './pages';

// Status names here exist only in the fixture's .lif.yml: the app must learn them from the config API.

const workflow = (name: string) =>
  `statuses:\n  - name: ${name}\n    color: "#ff8800"\n  - name: shipped\n    color: green\n    archive: true\n`;

/** Writes one item file straight into the store (the CLI would refuse a status outside the config). */
async function writeItem(lif: { lifPath: string; waitServed(id: string, title: string): Promise<void> }, id: string, status: string) {
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const title = `Item ${id}`;
  writeFileSync(
    join(lif.lifPath, `${id}--item.md`),
    `---\n# ${id}\ntitle: ${title}\nstatus: ${status}\ntype: task\ncreated_at: ${now}\nupdated_at: ${now}\n---\n\nbody\n`
  );
  await lif.waitServed(id, title);
}

type Page = import('@playwright/test').Page;
// The status leads the properties of the open item (beans-d3tb): its glyph, named and titled by the status.
const badge = (page: Page) => page.getByTestId('details').getByTestId('status').first();
/** Before this marker every status reads as unknown, so an "unknown" assertion proves nothing. */
const workflowLoaded = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-workflow', 'ready');

const find = (page: Page) => new ItemToolbarPage(page);

test.describe('a custom workflow in .lif.yml', () => {
  test.use({ lifConfigExtra: workflow('review') });

  test('a configured status shows its name and its colour from the API', async ({ page, lif }) => {
    await writeItem(lif, 'wf-a1', 'review');
    await page.goto(`${lif.baseURL}/items?item=wf-a1`);
    await workflowLoaded(page);
    await expect(badge(page)).toHaveText('review');
    await expect(badge(page)).toHaveAttribute('data-known', 'true');
    await expect(badge(page)).toHaveCSS('color', 'rgb(255, 136, 0)');
  });

  test('a status the configuration lacks keeps its name and the neutral colour', async ({ page, lif }) => {
    await writeItem(lif, 'wf-a2', 'limbo');
    await page.goto(`${lif.baseURL}/items?item=wf-a2`);
    await workflowLoaded(page);
    await expect(badge(page)).toHaveText('limbo');
    await expect(badge(page)).toHaveAttribute('data-known', 'false');
    await expect(badge(page)).toHaveAttribute('data-color', '');
  });
});

test.describe('the same item after .lif.yml renames the status', () => {
  test.use({ lifConfigExtra: workflow('qa') });

  test('the old name is unknown, no code change', async ({ page, lif }) => {
    await writeItem(lif, 'wf-b0', 'qa');
    await writeItem(lif, 'wf-b1', 'review');
    // The new name is known first: that proves the store loaded this configuration.
    await page.goto(`${lif.baseURL}/items?item=wf-b0`);
    await expect(badge(page)).toHaveText('qa');
    await expect(badge(page)).toHaveAttribute('data-known', 'true');
    await workflowLoaded(page);
    await page.goto(`${lif.baseURL}/items?item=wf-b1`);
    await workflowLoaded(page);
    await expect(badge(page)).toHaveText('review');
    await expect(badge(page)).toHaveAttribute('data-known', 'false');
  });
});

test('the items table draws no row before the workflow has loaded', async ({ page, lif }) => {
  await lif.create('Held back');
  await lif.waitCount(1);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/graphql/, async (route) => {
    // urql sends a short query as a GET (the query in the URL) and a long one as a POST.
    const request = route.request();
    if (/operationName(=|":")Workflow\b/.test(request.url() + (request.postData() ?? ''))) await held;
    await route.continue();
  });
  await page.goto(`${lif.baseURL}/items`);
  // The ID set and the snapshot arrive on the socket while the workflow request waits.
  await expect(find(page).count()).toHaveText('1 item');
  await expect(page.locator('html')).not.toHaveAttribute('data-workflow', 'ready');
  await expect(page.getByRole('row', { name: /Held back/ })).toHaveCount(0);
  release();
  await workflowLoaded(page);
  await expect(page.getByRole('row', { name: /Held back/ })).toBeVisible();
});
