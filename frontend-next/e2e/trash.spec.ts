import type { Locator, Page } from '@playwright/test';
import { test, expect } from './app';

/** The page event that `showTrashed` sends; the drawer delete (a later task) is its sender. */
const showTrashed = (page: Page, id: string, title: string) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('lif:trashed', { detail })), { id, title });

const notice = (page: Page) => page.getByTestId('trash-undo');
const trashed = (page: Page, title: string) => page.getByTestId('trashed-item').filter({ hasText: title });

test.describe('trash', () => {
  test('the navigation leads to the Trash page', async ({ app, page }) => {
    await app.goto('/items');
    await app.shell.navLink('Trash').click();
    await expect(page).toHaveURL(/\/trash$/);
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await expect(page.getByText('The trash is empty.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empty trash' })).toBeDisabled();
  });

  test('an item deleted through the CLI is listed and Restore brings it back with its link', async ({ lif, app, page }) => {
    const epic = await lif.create('Epic of the doomed', { type: 'epic' });
    const task = await lif.create('Doomed task', { parent: epic });
    lif.run(['delete', '-f', epic]);
    await app.goto('/trash');
    await expect(trashed(page, 'Epic of the doomed')).toContainText(epic);
    await trashed(page, 'Epic of the doomed').getByRole('button', { name: /Restore/ }).click();
    await expect(page.getByTestId('trash-result')).toHaveText('Restored Epic of the doomed.');
    await expect(page.getByText('The trash is empty.')).toBeVisible();

    await app.goto('/items');
    await expect(app.items.domRow('Epic of the doomed')).toBeVisible();
    expect(JSON.parse(lif.run(['show', '--json', task])).parent).toBe(epic);
  });

  test('Restore names the links it could not put back', async ({ lif, app, page }) => {
    const epic = await lif.create('Epic with a lost child', { type: 'epic' });
    const task = await lif.create('Child that is gone too', { parent: epic });
    lif.run(['delete', '-f', epic]);
    lif.run(['delete', '-f', task]);
    await app.goto('/trash');
    await trashed(page, 'Epic with a lost child').getByRole('button', { name: /Restore/ }).click();
    await expect(page.getByTestId('trash-result')).toContainText('Restored Epic with a lost child.');
    await expect(page.getByTestId('trash-result')).toContainText(`the parent link of ${task}`);
    // The child stays in the trash.
    await expect(trashed(page, 'Child that is gone too')).toBeVisible();
  });

  test('Empty trash asks first and then removes everything for good', async ({ lif, app, page }) => {
    const a = await lif.create('First to go');
    const b = await lif.create('Second to go');
    lif.run(['delete', '-f', a]);
    lif.run(['delete', '-f', b]);
    await app.goto('/trash');
    await expect(page.getByTestId('trashed-item')).toHaveCount(2);

    await page.getByRole('button', { name: 'Empty trash' }).click();
    const dialog = page.getByRole('dialog', { name: 'Empty the trash?' });
    await expect(dialog).toContainText('2 items');
    // The dialog sits above the bottom navigation (phone) and its buttons are the ones a click reaches.
    const topmost = (target: Locator) =>
      target.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    expect(await topmost(dialog.getByRole('button', { name: 'Empty trash' }))).toBe(true);
    const bar = app.shell.bottomBar();
    if (await bar.isVisible()) {
      // The scrim covers the bar: no link of it is under the pointer.
      expect(await bar.locator('a').first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(false);
    }
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('trashed-item')).toHaveCount(2);

    await page.getByRole('button', { name: 'Empty trash' }).click();
    await page.getByRole('dialog', { name: 'Empty the trash?' }).getByRole('button', { name: 'Empty trash' }).click();
    await expect(page.getByTestId('trash-result')).toHaveText('Removed 2 items for good.');
    await expect(page.getByText('The trash is empty.')).toBeVisible();
    expect(lif.run(['trash', 'list', '--json']).trim()).toBe('[]');
  });

  test('Empty trash keeps an item deleted after the list was made', async ({ lif, app, page }) => {
    const a = await lif.create('Listed and confirmed');
    const b = await lif.create('Deleted while the dialog is open');
    lif.run(['delete', '-f', a]);
    await app.goto('/trash');
    await expect(page.getByTestId('trashed-item')).toHaveCount(1);
    await page.getByRole('button', { name: 'Empty trash' }).click();
    const dialog = page.getByRole('dialog', { name: 'Empty the trash?' });
    await expect(dialog).toContainText('1 item');

    // Another client deletes while the person decides; the dialog counted only the first.
    await new Promise((r) => setTimeout(r, 20));
    lif.run(['delete', '-f', b]);
    await dialog.getByRole('button', { name: 'Empty trash' }).click();
    await expect(page.getByTestId('trash-result')).toHaveText('Removed 1 item for good.');
    await expect(trashed(page, 'Deleted while the dialog is open')).toBeVisible();
    expect(JSON.parse(lif.run(['trash', 'list', '--json'])).map((e: { id: string }) => e.id)).toEqual([b]);
  });

  test('the Undo notice restores the item', async ({ lif, app, page }) => {
    const id = await lif.create('Item to undo');
    await app.goto('/items');
    await expect(app.items.domRow('Item to undo')).toBeVisible();
    lif.run(['delete', '-f', id]);
    await expect(app.items.domRow('Item to undo')).toBeHidden();

    await showTrashed(page, id, 'Item to undo');
    await expect(notice(page)).toHaveText(/Moved Item to undo to the trash\.\s*Undo/);
    await notice(page).getByRole('button', { name: 'Undo' }).click();
    await expect(notice(page)).toContainText('Restored Item to undo.');
    await expect(app.items.domRow('Item to undo')).toBeVisible();
    expect(lif.run(['trash', 'list', '--json']).trim()).toBe('[]');
  });

  test('the Undo notice goes away after ten seconds', async ({ lif, app, page }) => {
    test.setTimeout(40_000);
    const id = await lif.create('Item to forget');
    await app.goto('/items');
    await showTrashed(page, id, 'Item to forget');
    await expect(notice(page)).toContainText('Moved Item to forget to the trash.');
    await expect(notice(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    await expect(notice(page).getByRole('button', { name: 'Undo' })).toBeHidden({ timeout: 13_000 });
  });
});
