import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures';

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

const badge = (page: import('@playwright/test').Page) => page.getByTestId('details').getByTestId('status');

test.describe('a custom workflow in .lif.yml', () => {
  test.use({ lifConfigExtra: workflow('review') });

  test('a configured status shows its name and its colour from the API', async ({ page, lif }) => {
    await writeItem(lif, 'wf-a1', 'review');
    await page.goto(`${lif.baseURL}/items/wf-a1/details`);
    await expect(badge(page)).toHaveText('review');
    await expect(badge(page)).toHaveAttribute('data-known', 'true');
    await expect(badge(page).locator('span')).toHaveCSS('background-color', 'rgb(255, 136, 0)');
  });

  test('a status the configuration lacks keeps its name and the neutral colour', async ({ page, lif }) => {
    await writeItem(lif, 'wf-a2', 'limbo');
    await page.goto(`${lif.baseURL}/items/wf-a2/details`);
    await expect(badge(page)).toHaveText('limbo');
    await expect(badge(page)).toHaveAttribute('data-known', 'false');
    await expect(badge(page)).toHaveAttribute('data-color', '');
  });
});

test.describe('the same item after .lif.yml renames the status', () => {
  test.use({ lifConfigExtra: workflow('qa') });

  test('the old name is unknown, no code change', async ({ page, lif }) => {
    await writeItem(lif, 'wf-b1', 'review');
    await page.goto(`${lif.baseURL}/items/wf-b1/details`);
    await expect(badge(page)).toHaveText('review');
    await expect(badge(page)).toHaveAttribute('data-known', 'false');
  });
});
