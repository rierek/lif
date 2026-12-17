import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Delete in the drawer: the dialog asks the server what the delete changes, names it, and moves the item into the trash.

/** Counts the requests that ask for what a delete changes, and optionally holds each answer back for `holdMs`. */
function watchInfo(page: Page, holdMs = 0) {
  const seen = { count: 0 };
  page.route(/\/api\/graphql/, async (route) => {
    const request = route.request();
    if (/operationName=ItemDeleteInfo/.test(request.url()) || /"operationName":"ItemDeleteInfo"/.test(request.postData() ?? '')) {
      seen.count++;
      if (holdMs) await new Promise((r) => setTimeout(r, holdMs));
    }
    await route.continue();
  });
  return seen;
}

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Delete item' });
const listHoldsFocus = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('table, [role="grid"]'));

test.describe('delete', () => {
  test('the dialog asks once, shows a loading state, and names the item, its links and its attachments', async ({ lif, app, page }) => {
    const epic = await lif.create('Epic to delete', { type: 'epic', attachments: { 'design.md': '# Design\n', 'spec.pdf': 'x' } });
    const child = await lif.create('Child of the epic', { parent: epic });
    const blocker = await lif.create('Blocks the epic', { type: 'epic', blocking: epic });
    const waiter = await lif.create('Waits for the epic', { type: 'epic', blockedBy: epic });
    const info = watchInfo(page, 400);
    await app.goto(`/items?item=${epic}`);
    await expect(app.items.deleteButton()).toBeEnabled();
    expect(await app.items.actions().getByRole('button').last().textContent()).toBe('Delete');

    await app.items.deleteButton().click();
    const dialog = dialogOf(page);
    await expect(dialog.getByTestId('delete-loading')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeDisabled();
    await expect(dialog.getByTestId('delete-loading')).toBeHidden();
    expect(info.count).toBe(1);

    const facts = dialog.getByTestId('delete-item');
    await expect(facts).toContainText('Epic to delete');
    await expect(facts).toContainText(epic);
    await expect(facts).toContainText(new RegExp(`${epic}.*\\.md`));
    const links = dialog.getByTestId('delete-links');
    await expect(links.getByRole('listitem')).toHaveCount(3);
    await expect(links.getByRole('listitem').filter({ hasText: child })).toContainText(/Child of the epic .*, child/);
    await expect(links.getByRole('listitem').filter({ hasText: blocker })).toContainText(/Blocks the epic .*, blocks this/);
    await expect(links.getByRole('listitem').filter({ hasText: waiter })).toContainText(/Waits for the epic .*, blocked by this/);
    await expect(dialog).toContainText('The links are removed from these items; children lose their parent. The links come back when the item is restored.');
    await expect(dialog.getByTestId('delete-attachments').getByRole('listitem')).toHaveText(['design.md', 'spec.pdf']);
    await expect(dialog).toContainText('The item and its attachments move to the trash; you can restore them there.');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: /Archive/ })).toHaveCount(0);
    expect(info.count).toBe(1);
  });

  test('an item with no links and no attachments names neither', async ({ lif, app, page }) => {
    const id = await lif.create('Lonely item');
    await app.goto(`/items?item=${id}`);
    await app.items.deleteButton().click();
    const dialog = dialogOf(page);
    await expect(dialog.getByTestId('delete-item')).toContainText('Lonely item');
    await expect(dialog.getByTestId('delete-links')).toHaveCount(0);
    await expect(dialog.getByTestId('delete-attachments')).toHaveCount(0);
    await expect(dialog).not.toContainText('children lose their parent');
  });

  test('Cancel deletes nothing and gives the focus back to Delete', async ({ lif, app, page }) => {
    const id = await lif.create('Keep me');
    await app.goto(`/items?item=${id}`);
    await app.items.deleteButton().click();
    await dialogOf(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(dialogOf(page)).toBeHidden();
    await expect(app.items.deleteButton()).toBeFocused();
    expect(lif.run(['show', id])).toContain('Keep me');
  });

  test('Move to trash moves the item and its links, closes the drawer, puts the focus on the list and offers Undo', async ({ lif, app, page }) => {
    const epic = await lif.create('Doomed epic', { type: 'epic', attachments: { 'note.md': 'n' } });
    const child = await lif.create('Orphaned child', { parent: epic });
    const waiter = await lif.create('Freed waiter', { type: 'epic', blockedBy: epic });
    await app.goto(`/items?item=${epic}`);
    await app.items.deleteButton().click();
    const dialog = dialogOf(page);
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Move to trash' }).click();

    await expect(dialog).toBeHidden();
    await expect(page).not.toHaveURL(/item=/);
    await expect(app.items.drawer()).toBeHidden();
    await expect(page.getByTestId('trash-undo')).toContainText('Moved Doomed epic to the trash.');
    await expect.poll(() => listHoldsFocus(page)).toBe(true);

    expect(() => lif.run(['show', epic])).toThrow();
    expect(lif.run(['trash', 'list'])).toContain(epic);
    expect(lif.run(['show', child])).not.toContain(`parent: ${epic}`);
    expect(lif.run(['show', waiter])).not.toContain(epic);

    // Undo brings it back with the links.
    await page.getByTestId('trash-undo').getByRole('button', { name: 'Undo' }).click();
    expect(lif.run(['show', epic])).toContain('Doomed epic');
    expect(lif.run(['show', child])).toContain(`parent: ${epic}`);
  });

  test('a conflict keeps the dialog, says so, asks the server again and then deletes', async ({ lif, app, page }) => {
    const id = await lif.create('Contested item');
    const info = watchInfo(page);
    await app.goto(`/items?item=${id}`);
    await app.items.deleteButton().click();
    const dialog = dialogOf(page);
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeEnabled();
    expect(info.count).toBe(1);

    // The file changes while the dialog is open: the etag it holds is stale.
    lif.run(['update', id, '--title', 'Contested item, edited']);
    // The server has read the file once the live row shows the title; before that it would answer the second question with the old etag.
    await expect(app.items.domRow('Contested item, edited')).toBeVisible();
    await dialog.getByRole('button', { name: 'Move to trash' }).click();
    await expect(dialog.getByTestId('delete-alert')).toHaveText('This item changed on disk. Check the list again before you delete.');
    await expect(dialog).toBeVisible();
    await expect.poll(() => info.count).toBe(2);
    await expect(dialog.getByTestId('delete-item')).toContainText('Contested item, edited');
    expect(lif.run(['show', id])).toContain('Contested item, edited');

    await dialog.getByRole('button', { name: 'Move to trash' }).click();
    await expect(dialog).toBeHidden();
    expect(() => lif.run(['show', id])).toThrow();
    expect(lif.run(['trash', 'list'])).toContain(id);
  });
});
