import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Delete from the menu of a row and of the drawer (beans-saaw, beans-acxn): the dialog asks the server what the delete changes, names it,
// and moves the item into the trash; the message that follows offers Undo (beans-sig8, beans-1ddf).

/** Counts the requests that ask what a delete changes, and optionally holds each answer back for `holdMs`. */
function watchInfo(page: Page, hold?: Promise<void>) {
  const seen = { count: 0 };
  void page.route(/\/api\/graphql/, async (route) => {
    const request = route.request();
    if (/operationName=ItemDeleteInfo/.test(request.url()) || /"operationName":"ItemDeleteInfo"/.test(request.postData() ?? '')) {
      seen.count++;
      await hold;
    }
    await route.continue();
  });
  return seen;
}

test.describe('delete', () => {
  test('every row has a menu with Delete last, in the danger colour (beans-bb0h check)', async ({ lif, app }) => {
    const a = await lif.create('Row with children', { type: 'epic' });
    await lif.create('Row without children');
    await lif.create('Child row', { parent: a });
    await app.goto('/items');
    for (const title of ['Row with children', 'Row without children', 'Child row']) {
      await app.items.rowMenu(title).click();
      // The menu code loads on the first press: wait for the menu before reading its entries (`allTextContents` does not wait).
      await expect(app.items.menuEntry('Delete')).toBeVisible();
      const entries = await app.page.getByRole('menuitem').allTextContents();
      expect(entries.at(-1), title).toBe('Delete');
      await expect(app.items.menuEntry('Delete')).toHaveAttribute('data-appearance', 'danger');
      await app.page.keyboard.press('Escape');
      await expect(app.page.getByRole('menu')).toHaveCount(0);
    }
  });

  test('the dialog asks once, shows a loading state, and names the item, its links and its attachments as lists', async ({ lif, app }) => {
    const epic = await lif.create('Epic to delete', { type: 'epic', attachments: { 'design.md': '# Design\n', 'spec.pdf': 'x' } });
    const child = await lif.create('Child of the epic', { parent: epic });
    const blocker = await lif.create('Blocks the epic', { type: 'epic', blocking: epic });
    const waiter = await lif.create('Waits for the epic', { type: 'epic', blockedBy: epic });
    // The answer waits until the loading state was seen: the dialog may show later than any fixed delay.
    let answer = () => {};
    const info = watchInfo(app.page, new Promise<void>((resolve) => (answer = resolve)));
    await app.goto('/items');
    await app.items.rowMenu('Epic to delete').click();
    await app.items.menuEntry('Delete').click();
    const dialog = app.items.deleteDialog();
    await expect(dialog.getByTestId('delete-loading')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeDisabled();
    answer();
    await expect(dialog.getByTestId('delete-loading')).toBeHidden();
    expect(info.count).toBe(1);

    const facts = dialog.getByTestId('delete-item');
    await expect(facts).toContainText('Epic to delete');
    await expect(facts).toContainText(epic);
    await expect(facts).toContainText(new RegExp(`${epic}.*\\.md`));
    const links = dialog.getByTestId('delete-links').getByRole('listitem');
    await expect(links).toHaveCount(3);
    await expect(links.filter({ hasText: child })).toContainText('Child of the epic');
    await expect(links.filter({ hasText: child })).toContainText('child');
    await expect(links.filter({ hasText: blocker })).toContainText('blocks this');
    await expect(links.filter({ hasText: waiter })).toContainText('blocked by this');
    await expect(dialog).toContainText('The links are removed from these items; children lose their parent. The links come back when the item is restored.');
    await expect(dialog.getByTestId('delete-attachments').getByRole('listitem')).toHaveText(['design.md', 'spec.pdf']);
    await expect(dialog).toContainText('The item and its attachments move to the trash; you can restore them there.');
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: /Archive/ })).toHaveCount(0);
    expect(info.count).toBe(1);
  });

  test('an item with no links and no attachments names neither', async ({ lif, app }) => {
    await lif.create('Lonely item');
    await app.goto('/items');
    await app.items.rowMenu('Lonely item').click();
    await app.items.menuEntry('Delete').click();
    const dialog = app.items.deleteDialog();
    await expect(dialog.getByTestId('delete-item')).toContainText('Lonely item');
    await expect(dialog.getByTestId('delete-links')).toHaveCount(0);
    await expect(dialog.getByTestId('delete-attachments')).toHaveCount(0);
    await expect(dialog).not.toContainText('children lose their parent');
  });

  test('Cancel deletes nothing and gives the focus back to the menu button', async ({ lif, app }) => {
    const id = await lif.create('Keep me');
    await app.goto('/items');
    await app.items.rowMenu('Keep me').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Cancel' }).click();
    await expect(app.items.deleteDialog()).toBeHidden();
    await expect(app.items.rowMenu('Keep me')).toBeFocused();
    expect(lif.run(['show', id])).toContain('Keep me');
  });

  test('Move to trash moves the item and its links, closes the drawer, puts the focus on the list and offers Undo; Undo restores it', async ({ lif, app }) => {
    const epic = await lif.create('Doomed epic', { type: 'epic', attachments: { 'note.md': 'n' } });
    const child = await lif.create('Orphaned child', { parent: epic });
    const waiter = await lif.create('Freed waiter', { type: 'epic', blockedBy: epic });
    await app.goto(`/items?item=${epic}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Delete').click();
    const dialog = app.items.deleteDialog();
    await expect(dialog.getByRole('button', { name: 'Move to trash' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Move to trash' }).click();

    await expect(dialog).toBeHidden();
    await expect(app.page).not.toHaveURL(/item=/);
    await expect(app.items.drawer()).toBeHidden();
    await expect(app.items.notice()).toContainText('Moved “Doomed epic” to the trash.');
    await expect(app.items.domRow('Doomed epic')).toHaveCount(0);
    await expect.poll(() => app.items.listHoldsFocus()).toBe(true);

    expect(() => lif.run(['show', epic])).toThrow();
    expect(lif.run(['trash', 'list'])).toContain(epic);
    expect(lif.run(['show', child])).not.toContain(`parent: ${epic}`);
    expect(lif.run(['show', waiter])).not.toContain(epic);

    // Undo brings it back with the links.
    await app.items.notice().getByRole('button', { name: 'Undo' }).click();
    await expect(app.items.notice()).toContainText('Restored “Doomed epic”.');
    await expect(app.items.domRow('Doomed epic')).toBeVisible();
    expect(lif.run(['show', epic])).toContain('Doomed epic');
    expect(lif.run(['show', child])).toContain(`parent: ${epic}`);
  });

  test('a second delete of the same item after Undo shows a new message with Undo and a new time', async ({ lif, app }) => {
    const id = await lif.create('Again and again');
    // The page's clock: the ten seconds of a message pass at once, not in real time.
    await app.page.clock.install();
    await app.goto('/items');
    // The live region is in the page before any message, and empty.
    await expect(app.page.locator('#messages')).toBeEmpty();
    const remove = async () => {
      await app.items.rowMenu('Again and again').click();
      await app.items.menuEntry('Delete').click();
      await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    };
    await remove();
    await expect(app.items.notice()).toContainText('Moved “Again and again” to the trash.');
    await app.items.notice().getByRole('button', { name: 'Undo' }).click();
    await expect(app.items.notice()).toContainText('Restored “Again and again”.');
    // The focus is back on the list: the Undo button that had it is gone.
    await expect.poll(() => app.items.listHoldsFocus()).toBe(true);
    await expect(app.items.domRow('Again and again')).toBeVisible();
    // Five of the ten seconds of this message pass.
    await app.page.clock.fastForward(5_000);

    await remove();
    await expect(app.items.notice()).toContainText('Moved “Again and again” to the trash.');
    await expect(app.items.notice().getByRole('button', { name: 'Undo' })).toBeVisible();
    // The time started again with the second message: it is still there after more than what was left of the last ten seconds.
    await app.page.clock.fastForward(6_000);
    await expect(app.items.notice().getByRole('button', { name: 'Undo' })).toBeVisible();
    await app.items.notice().getByRole('button', { name: 'Undo' }).click();
    await expect(app.items.notice()).toContainText('Restored “Again and again”.');
    expect(lif.run(['show', id])).toContain('Again and again');
    // The pointer rested on Undo, which is gone without a leave (Safari sends none): the answer goes all the same.
    await app.page.clock.fastForward(11_000);
    await expect(app.page.locator('#messages')).toBeEmpty();
  });

  test('Delete is off with a reason while the connection is stale, and does nothing', async ({ lif, app }) => {
    await lif.create('Held item');
    await app.goto('/items');
    await expect(app.connection.root()).toHaveAttribute('data-state', 'live');
    // The menu code loads on its first use, from the server: open the menu once before the server goes.
    await app.items.rowMenu('Held item').click();
    await expect(app.items.menuEntry('Delete')).toBeEnabled();
    await app.page.keyboard.press('Escape');
    await expect(app.page.getByRole('menu')).toHaveCount(0);
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale');
    await app.items.rowMenu('Held item').click();
    const entry = app.items.menuEntry('Delete');
    await expect(entry).toBeDisabled();
    // The reason shows in the entry, not only as a tooltip: a touch screen has none.
    await expect(entry).toContainText('The list may be out of date. Changes are paused.');
    await expect(entry).toHaveAccessibleDescription('The list may be out of date. Changes are paused.');
    await entry.click({ force: true });
    await expect(app.items.deleteDialog()).toHaveCount(0);
    await lif.startServer();
  });

  test('the message goes away by itself and Dismiss closes it; the list does not move', async ({ lif, app }) => {
    test.setTimeout(40_000);
    await lif.create('Item to forget');
    await lif.create('Neighbour');
    await app.goto('/items');
    const before = await app.items.domRow('Neighbour').boundingBox();
    await app.items.rowMenu('Item to forget').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    await expect(app.items.notice()).toContainText('Moved “Item to forget” to the trash.');
    const during = await app.items.domRow('Neighbour').boundingBox();
    expect(during!.x).toBe(before!.x);
    await app.items.notice().getByRole('button', { name: 'Dismiss' }).click();
    await expect(app.items.notice()).toHaveCount(0);
    await app.items.rowMenu('Neighbour').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    await expect(app.items.notice()).toContainText('Moved “Neighbour” to the trash.');
    await expect(app.items.notice()).toBeHidden({ timeout: 13_000 });
  });

  test('a conflict keeps the dialog, says so, asks the server again and then deletes', async ({ lif, app }) => {
    const id = await lif.create('Contested item');
    const info = watchInfo(app.page);
    await app.goto('/items');
    await app.items.rowMenu('Contested item').click();
    await app.items.menuEntry('Delete').click();
    const dialog = app.items.deleteDialog();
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
