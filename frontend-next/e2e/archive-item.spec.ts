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

  test('archiving a row by keyboard moves the focus to the next row, the previous one for the last', async ({ lif, app, page }) => {
    await lif.create('Poster a');
    await lif.create('Poster b', { status: 'completed' });
    await lif.create('Poster c', { status: 'completed' });
    await app.goto('/items?sort=title');
    const archiveRow = async (title: string) => {
      await app.items.domRow(title).focus();
      await app.items.rowMenu(title).focus();
      await page.keyboard.press('Enter');
      // The menu moves the focus to its first entry once it is open: only then is a key meant for the entry.
      await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);
      await app.items.menuEntry('Archive').press('Enter');
      await expect(app.items.domRow(title)).toHaveCount(0);
    };
    await archiveRow('Poster b');
    await expect(app.items.domRow('Poster c')).toBeFocused();
    await archiveRow('Poster c');
    await expect(app.items.domRow('Poster a')).toBeFocused();
  });

  for (const action of ['Archive', 'Delete'] as const)
    test(`${action} of a child opened from its parent's drawer leaves the focus on the title of that drawer`, async ({ lif, app }) => {
      const parent = await lif.create('Spring campaign', { type: 'epic' });
      await lif.create('Poster draft', { status: 'completed', parent });
      await app.goto(`/items?item=${parent}`);
      await app.items.drawer().getByRole('row', { name: /Poster draft/ }).getByRole('link', { name: 'Poster draft' }).click();
      await expect(app.items.drawerTitle('Poster draft')).toBeVisible();
      await app.items.drawerMenu().last().click();
      await app.items.menuEntry(action).click();
      if (action === 'Delete') await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
      await expect(app.items.drawerTitle('Poster draft')).toHaveCount(0);
      await expect(app.items.drawerOf('Spring campaign').getByRole('heading', { name: 'Spring campaign' })).toBeFocused();
    });

  test('the reason of the grey buttons stands under them on a phone', async ({ lif, app, page }, info) => {
    test.skip(info.project.name !== 'phone', 'a window with a pointer reads the hover text');
    const done = await lif.create('Poster draft', { status: 'completed' });
    const gone = await lif.create('Poster print', { status: 'completed' });
    await archive(lif, gone);
    const reason = 'The list may be out of date. Changes are paused.';
    for (const [id, name] of [[done, 'Archive'], [gone, 'Unarchive']] as const) {
      await app.goto(`/items?item=${id}`);
      const button = app.items.drawer().getByRole('button', { name, exact: true });
      await expect(button).toBeEnabled();
      await expect(app.items.drawer().getByText(reason)).toHaveCount(0);
      await lif.stopServer();
      await expect(button).toBeDisabled();
      await expect(app.items.drawer().getByText(reason)).toBeVisible();
      await lif.startServer();
    }
  });

  test('W on an archived item without children says so and stays', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed' });
    await archive(lif, done);
    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawer().getByText('Archived. Unarchive it to change it.')).toBeVisible();
    await page.keyboard.press('Shift+W');
    await expect(page.getByText('This item has no children.')).toBeVisible();
    await expect(page).not.toHaveURL(/waves/);
  });

  test('the palette and the task boxes of an archived item name the archive', async ({ lif, app, page }) => {
    const done = await lif.create('Poster draft', { status: 'completed', body: '- [ ] Print it' });
    await archive(lif, done);
    await app.goto(`/items?item=${done}`);
    const reason = 'This item is archived. Unarchive it to change it.';
    await expect(app.items.drawer().getByText(`Task boxes are off. ${reason}`)).toBeVisible();
    await expect(app.items.drawer().getByRole('checkbox', { name: 'Print it' })).toBeDisabled();
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    await palette.getByRole('combobox').fill('new child');
    await expect(palette.getByRole('option', { name: /^New child/ })).toHaveAccessibleDescription(reason);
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
      // A narrow tablet has the modal sheet of a phone, and still no button.
      await page.setViewportSize({ width: 820, height: 900 });
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(app.items.drawerMenu()).toBeVisible();
      await expect(button).toHaveCount(0);
      await page.setViewportSize({ width: 1280, height: 900 });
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
    await expect(said(page, 'Archived “Poster draft” again.')).toBeVisible();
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
    await expect(said(page, '“Poster draft” was not archived: the archive already has a file with its name. Rename or remove that file, then try again.')).toBeVisible();
    await expect(said(page, `archive/${name}`)).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    await expect(app.items.domRow('Poster draft')).toBeVisible();

    const other = await lif.create('Poster print', { status: 'completed' });
    const otherName = readdirSync(lif.lifPath).find((file) => file.startsWith(`${other}--`))!;
    await archive(lif, other);
    mkdirSync(join(lif.lifPath, otherName));
    await app.goto(`/items?item=${other}`);
    await app.items.drawer().getByRole('button', { name: 'Unarchive' }).click();
    await expect(said(page, '“Poster print” was not unarchived: the items folder already has a file with its name.')).toContainText(otherName);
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
    await expect(said(page, 'Nothing was undone. “Poster draft” changed since. It is still archived.')).toBeVisible();
    expect(place(lif, done)).toBe('archive');
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(app.items.drawerTitle('Poster draft')).toBeVisible();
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
