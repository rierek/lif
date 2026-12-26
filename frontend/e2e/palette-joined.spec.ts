import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app';

/** The command palette with the saved views and the edit form (beans-qa3y). */

const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const field = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });
const views = (page: Page) => palette(page).getByRole('group', { name: 'Views' });

async function open(page: Page) {
  await page.keyboard.press('Control+k');
  await expect(field(page)).toBeFocused();
}

test.describe('command palette: saved views', () => {
  test('lists the views with digit and number, marks the open one, finds by typing and opens', async ({ page, lif, app }, info) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    await open(page);
    const first = views(page).getByRole('option').first();
    await expect(first).toContainText('Ready');
    await expect(first).toContainText('1');
    if (info.project.name !== 'phone') await expect(first).toHaveAttribute('aria-keyshortcuts', '1');
    await field(page).fill('road');
    await expect(views(page).getByRole('option')).toHaveText([/^Roadmap/]);
    await option(page, /^Roadmap/).first().click();
    await expect(palette(page)).toHaveCount(0);
    await expect(page).toHaveURL(/roadmap/);
    await open(page);
    await expect(views(page).getByRole('option', { name: /^Roadmap.*current/ })).toBeVisible();
  });

  test('off the Items page "Go to: Roadmap" stays while the view of that name shows more than the plain Roadmap', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    writeFileSync(join(lif.lifPath, 'views.yml'), 'views:\n  - id: roadmap\n    name: "Roadmap"\n    query: "view=roadmap&hidedone=1"\n');
    await app.goto('/trash');
    await page.getByRole('button', { name: 'Find an item or action' }).click();
    await expect(views(page).getByRole('option')).toHaveText([/^Roadmap/]);
    await palette(page).getByRole('group', { name: 'Go to' }).getByRole('option', { name: 'Roadmap' }).click();
    await expect(page).toHaveURL(/\/items\?view=roadmap$/);
    await expect(app.roadmap.grid()).toBeVisible();
  });

  test('a view picked over a form with unsaved text asks before it leaves', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await page.getByRole('dialog', { name: 'Alpha' }).getByRole('button', { name: 'Edit' }).click();
    await app.edit.title().fill('Alpha typed');
    await open(page);
    await expect(palette(page)).toContainText('Save or cancel the changes of the form first.');
    await expect(option(page, /^Set status/)).toHaveAttribute('aria-disabled', 'true');
    await field(page).fill('roadmap');
    await option(page, /^Roadmap/).first().click();
    await expect(palette(page)).toHaveCount(0);
    await expect(app.edit.discardDialog()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`item=${id}`));
    await expect(page).not.toHaveURL(/roadmap/);
  });

  test('Escape closes the link list of the description, then nothing of the palette is left over', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await lif.create('Linked thing');
    await app.goto(`/items?item=${id}`);
    await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
    const editor = page.getByRole('textbox', { name: 'Description' });
    await editor.click();
    await editor.pressSequentially('[[Link');
    const list = page.getByRole('option', { name: /Linked thing/ });
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(app.edit.form()).toBeVisible();
    // With the list open, Mod+K opens the palette; its Escape closes the palette alone.
    await editor.pressSequentially(' thing');
    await page.keyboard.press('Control+k');
    await expect(field(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
    await expect(app.edit.form()).toBeVisible();
  });
});
