// The first opening of the name box after a page load, in Chromium at both sizes and in WebKit: what is typed right after the pick
// lands in the box. Never wait for the focus between the pick and the typing: that wait hid the gap.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './app';

const QUERY = 'f.status=todo';
const stored = (lifPath: string) => readFileSync(join(lifPath, 'views.yml'), 'utf-8');
const items = (lifPath: string) => readdirSync(lifPath).filter((file) => file.endsWith('.md'));

test.beforeEach(async ({ lif }) => {
  await lif.create('Tb Alpha', { status: 'todo' });
  writeFileSync(join(lif.lifPath, 'views.yml'), `views:\n  - id: one\n    name: "One"\n    query: "${QUERY}"\n  - id: two\n    name: "Two"\n    query: "q=Tb"\n`);
});

for (const entry of ['Rename…', 'Save as new view…']) {
  for (const by of ['pointer', 'keys']) {
    test(`first "${entry}" by ${by}: what is typed at once lands in the box, and no list key runs`, async ({ page, lif, app }) => {
      await app.goto(`/items?${QUERY}&saved=one`);
      const row = page.getByRole('grid', { name: 'Items' }).locator('[tabindex="0"]').first();
      await row.focus();
      const title = page.locator('main h1 button');
      const choice = page.getByRole('menuitem', { name: entry });
      const before = items(lif.lifPath);
      if (by === 'pointer') {
        await title.click();
        await choice.click();
      } else {
        await title.press('Enter');
        await choice.press('Enter');
      }
      await page.keyboard.type('next week 2');
      await page.keyboard.press('Enter');
      await expect(title).toHaveAccessibleName('next week 2');
      expect(stored(lif.lifPath)).toContain('next week 2');
      expect(items(lif.lifPath)).toEqual(before);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('form', { name: 'New item' })).toHaveCount(0);
    });
  }
}

test('the title menu opens although a part that its entries open hangs', async ({ page, app }) => {
  await page.route('**/saved-view-name-box-*', () => new Promise<void>(() => {}));
  await app.goto(`/items?${QUERY}&saved=one`);
  await page.locator('main h1 button').click();
  await expect(page.getByRole('menuitem', { name: 'Rename…' })).toBeVisible();
});
