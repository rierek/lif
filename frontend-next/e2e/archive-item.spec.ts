import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Archive and unarchive one item (beans-ld9i): the menu of a finished item and, on the phone, a button in its drawer; the head of an
// archived item with "Unarchive"; both with Undo, and the palette for both.

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

/** Where the file of an item lies. */
function place(lif: { lifPath: string }, id: string): 'live' | 'archive' | undefined {
  const holds = (dir: string) => existsSync(dir) && readdirSync(dir, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name.startsWith(`${id}--`));
  if (holds(lif.lifPath)) return 'live';
  if (holds(join(lif.lifPath, 'archive'))) return 'archive';
}

const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const archive = (lif: { graphql: (query: string) => Promise<unknown> }, id: string) => lif.graphql(`mutation { archiveItem(id: "${id}") }`);

test.describe('archive one item', () => {
  test('a row of a finished item archives without a question, and Undo brings it back to its row', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    await lif.create('Poster print');
    await app.goto('/items');
    await app.items.rowMenu('Poster print').click();
    await expect(app.items.menuEntry('Delete')).toBeVisible();
    await expect(app.items.menuEntry('Archive')).toHaveCount(0);
    await app.items.closeMenu();

    await app.items.rowMenu('Poster draft').click();
    await expect(app.items.menuEntry('Complete')).toHaveCount(0);
    await app.items.menuEntry('Archive').click();
    await expect(said(page, 'Archived “Poster draft”.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(app.items.domRow('Poster draft')).toHaveCount(0);
    expect(place(lif, done)).toBe('archive');
    await expect.poll(() => app.items.listHoldsFocus()).toBe(true);

    await undo(page).click();
    await expect(said(page, 'Restored “Poster draft”.')).toBeVisible();
    await expect(app.items.domRow('Poster draft')).toBeFocused();
    expect(place(lif, done)).toBe('live');
    await expect(undo(page)).toHaveCount(0);
  });

  test('from the drawer the item closes with its sheet; the phone has a button beside the status', async ({ lif, app, page }, info) => {
    const phone = info.project.name === 'phone';
    const done = await lif.create('Poster draft', { status: 'completed' });
    await lif.create('Poster print');
    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawerTitle('Poster draft')).toBeVisible();
    const button = app.items.drawer().getByRole('button', { name: 'Archive', exact: true });
    if (phone) await button.click();
    else {
      await expect(button).toHaveCount(0);
      await app.items.drawerMenu().click();
      await app.items.menuEntry('Archive').click();
    }
    await expect(said(page, 'Archived “Poster draft”.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => app.items.listHoldsFocus()).toBe(true);
    expect(place(lif, done)).toBe('archive');

    await undo(page).click();
    await expect(app.items.domRow('Poster draft')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(place(lif, done)).toBe('live');
  });

  test('an archived item reads only, and Unarchive turns its drawer into the normal one, with Undo', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    await archive(lif, done);
    await app.goto(`/items?item=${done}`);
    const drawer = app.items.drawer();
    await expect(drawer.getByRole('heading', { name: 'Poster draft' })).toBeVisible();
    await expect(drawer.getByText('Archived', { exact: true })).toBeVisible();
    await expect(drawer.getByTestId('status')).toHaveAccessibleName('completed');
    await expect(app.edit.menuButton('Status')).toHaveCount(0);
    await expect(app.edit.pencil()).toHaveCount(0);
    await app.items.drawerMenu().click();
    await expect(page.getByRole('menuitem')).toHaveText(['Copy', 'Unarchive']);
    await app.items.closeMenu();

    await drawer.getByRole('button', { name: 'Unarchive' }).click();
    await expect(said(page, 'Unarchived “Poster draft”.')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeVisible();
    await expect(app.edit.pencil()).toBeVisible();
    await expect(drawer.getByText('Archived', { exact: true })).toHaveCount(0);
    await expect(drawer.getByRole('heading', { name: 'Poster draft' })).toBeFocused();
    await expect(drawer.getByTestId('path')).not.toContainText('archive/');
    expect(place(lif, done)).toBe('live');

    await undo(page).click();
    await expect(said(page, 'Restored “Poster draft”.')).toBeVisible();
    await expect(drawer.getByText('Archived', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('heading', { name: 'Poster draft' })).toBeFocused();
    expect(place(lif, done)).toBe('archive');
  });

  test('a name taken in the other folder refuses both moves with the reason, and nothing moves', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    const name = readdirSync(lif.lifPath).find((file) => file.startsWith(`${done}--`))!;
    mkdirSync(join(lif.lifPath, 'archive', name), { recursive: true });
    await app.goto('/items');
    await app.items.rowMenu('Poster draft').click();
    await app.items.menuEntry('Archive').click();
    await expect(said(page, `Nothing was changed. cannot archive ${done}: archive/${name} exists already`)).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    await expect(app.items.domRow('Poster draft')).toBeVisible();

    const other = await lif.create('Poster print', { status: 'completed' });
    const otherName = readdirSync(lif.lifPath).find((file) => file.startsWith(`${other}--`))!;
    await archive(lif, other);
    mkdirSync(join(lif.lifPath, otherName));
    await app.goto(`/items?item=${other}`);
    await app.items.drawer().getByRole('button', { name: 'Unarchive' }).click();
    await expect(said(page, `Nothing was changed. cannot unarchive ${other}: ${otherName} exists already`)).toBeVisible();
    await expect(app.items.drawer().getByText('Archived', { exact: true })).toBeVisible();
    expect(place(lif, other)).toBe('archive');
  });

  test('Undo does nothing once the item changed, and says so', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    await app.goto('/items');
    await app.items.rowMenu('Poster draft').click();
    await app.items.menuEntry('Archive').click();
    await expect(said(page, 'Archived “Poster draft”.')).toBeVisible();
    lif.run(['update', done, '--priority', 'high']);
    await undo(page).click();
    await expect(said(page, 'Nothing was undone. “Poster draft” changed since.')).toBeVisible();
    expect(place(lif, done)).toBe('archive');
  });

  test('archived parents and children are named by title and open', async ({ lif, app }) => {
    const parent = await lif.create('Spring campaign', { type: 'epic', status: 'completed' });
    const child = await lif.create('Poster draft', { status: 'completed', parent });
    await archive(lif, parent);
    await archive(lif, child);
    await app.goto(`/items?item=${child}`);
    await app.items.drawer().getByTestId('parent').getByRole('link', { name: 'Spring campaign' }).click();
    const sheet = app.items.drawerOf('Spring campaign');
    await expect(sheet.getByText('Archived', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('row', { name: /Poster draft/ })).toBeVisible();
    // No row menu in the children of an archived item.
    await expect(sheet.getByRole('button', { name: /Row actions/ })).toHaveCount(0);
  });

  test('a card of Waves that is archived is unarchived from its drawer and stays on the board', async ({ lif, app, page }) => {
    test.skip(page.viewportSize()!.width < 768, 'the canvas is for windows from 48rem');
    const root = await lif.create('Spring campaign', { type: 'epic' });
    const done = await lif.create('Poster draft', { status: 'completed', parent: root });
    await lif.create('Poster print', { parent: root });
    await archive(lif, done);
    await app.goto(`/items?view=waves&scope=${root}`);
    const card = page.locator(`[data-wave-card="${done}"]`);
    await card.click();
    await app.items.drawer().getByRole('button', { name: 'Unarchive' }).click();
    await expect(said(page, 'Unarchived “Poster draft”.')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeVisible();
    await expect(card).toBeVisible();
    expect(place(lif, done)).toBe('live');
  });

  test('the palette offers Archive to a finished item, and Unarchive with the reason for an archived one', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    const open = await lif.create('Poster print');
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    const option = (name: string | RegExp) => palette.getByRole('option', { name });

    await app.goto(`/items?item=${open}`);
    await expect(app.items.drawerTitle('Poster print')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(option(/^Archive/)).toHaveAccessibleDescription('Only finished items can be archived.');

    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawerTitle('Poster draft')).toBeVisible();
    await page.keyboard.press('Control+k');
    await option(/^Archive/).click();
    await expect(said(page, 'Archived “Poster draft”.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawer().getByText('Archived', { exact: true })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(palette).toContainText('This item is archived. Unarchive it to change it.');
    await expect(palette.getByRole('group', { name: 'Item' }).getByRole('option')).toHaveText([/^Show waves/, /^Copyy$/, /^Copy ID/, /^Unarchive/]);
    await palette.getByRole('combobox').fill('copy address');
    await option(/^Copy address/).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`item=${done}`);

    await page.keyboard.press('Control+k');
    await option(/^Unarchive/).click();
    await expect(said(page, 'Unarchived “Poster draft”.')).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeVisible();
  });
});
