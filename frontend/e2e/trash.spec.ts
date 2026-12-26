import type { Locator } from '@playwright/test';
import { answerWrites } from './pages';
import { test, expect } from './app';

// The Trash page (beans-sig8, beans-1ddf): its own place in the navigation, the deleted items with Restore, Empty trash behind a confirmation.

/** The element at the middle of `target` is `target` or inside it: nothing covers it. */
const topmost = (target: Locator) =>
  target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });

test.describe('trash', () => {
  test('the navigation leads to the Trash page, which shows what is in it', async ({ app }) => {
    await app.goto('/items');
    await app.shell.navLink('Trash').click();
    await expect(app.page).toHaveURL(/\/trash$/);
    await expect(app.page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await expect(app.trash.empty()).toBeVisible();
    await expect(app.trash.emptyButton()).toBeDisabled();
    await expect(app.shell.navLink('Trash')).toHaveAttribute('aria-current', 'page');
  });

  test('an item deleted through the CLI is listed and Restore brings it back with its link', async ({ lif, app }) => {
    const epic = await lif.create('Epic of the doomed', { type: 'epic' });
    const task = await lif.create('Doomed task', { parent: epic });
    lif.run(['delete', '-f', epic]);
    await app.goto('/trash');
    await expect(app.trash.entry('Epic of the doomed')).toContainText(epic);
    await app.trash.restore('Epic of the doomed').click();
    await expect(app.trash.result()).toHaveText('Restored Epic of the doomed.');
    await expect(app.trash.empty()).toBeVisible();

    await app.goto('/items');
    await expect(app.items.domRow('Epic of the doomed')).toBeVisible();
    expect(JSON.parse(lif.run(['show', '--json', task])).parent).toBe(epic);
  });

  test('on a phone the page is headed and the delete time stands under the title', async ({ lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    const title = 'A deleted item with a title that fills its line';
    lif.run(['delete', '-f', await lif.create(title)]);
    await app.goto('/trash');
    // Shown, not only read out: a hidden heading has a box of 1 px.
    expect((await app.page.getByRole('heading', { name: 'Trash' }).boundingBox())!.height).toBeGreaterThan(16);
    const entry = app.trash.entry(title);
    const name = (await entry.getByTitle(title, { exact: true }).boundingBox())!;
    const time = (await entry.getByText(/^Deleted /).boundingBox())!;
    expect(time.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    expect(name.width).toBeGreaterThan(150);
  });

  test('Restore names the links it could not put back', async ({ lif, app }) => {
    const epic = await lif.create('Epic with a lost child', { type: 'epic' });
    const task = await lif.create('Child that is gone too', { parent: epic });
    lif.run(['delete', '-f', epic]);
    lif.run(['delete', '-f', task]);
    await app.goto('/trash');
    await app.trash.restore('Epic with a lost child').click();
    await expect(app.trash.result()).toContainText('Restored Epic with a lost child.');
    await expect(app.trash.result()).toContainText(`the parent link of ${task}`);
    // The child stays in the trash.
    await expect(app.trash.entry('Child that is gone too')).toBeVisible();
  });

  for (const { operation, act, text } of [
    { operation: 'RestoreItem', act: 'restore', text: 'Restore Lost restore: No answer from the server. The change may have been saved.' },
    { operation: 'EmptyTrash', act: 'empty', text: 'Empty the trash: No answer from the server. The change may have been saved.' }
  ] as const) {
    test(`${act} with a broken connection does not claim that it failed`, async ({ page, lif, app }) => {
      await answerWrites(page, operation, (route) => route.abort('failed'));
      const id = await lif.create('Lost restore');
      lif.run(['delete', '-f', id]);
      await app.goto('/trash');
      if (act === 'restore') await app.trash.restore('Lost restore').click();
      else {
        await app.trash.emptyButton().click();
        await app.trash.emptyDialog().getByRole('button', { name: 'Empty trash' }).click();
      }
      await expect(app.trash.result()).toHaveText(text);
    });
  }

  test('Empty trash asks first, says it cannot be undone, and then removes everything for good', async ({ lif, app }) => {
    const a = await lif.create('First to go');
    const b = await lif.create('Second to go');
    lif.run(['delete', '-f', a]);
    lif.run(['delete', '-f', b]);
    await app.goto('/trash');
    await expect(app.trash.entries()).toHaveCount(2);

    await app.trash.emptyButton().click();
    const dialog = app.trash.emptyDialog();
    await expect(dialog).toContainText('2 items');
    await expect(dialog).toContainText('It cannot be undone.');
    // The dialog sits above the bottom navigation (phone): the button a click reaches is its own.
    expect(await topmost(dialog.getByRole('button', { name: 'Empty trash' }))).toBe(true);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await expect(app.trash.entries()).toHaveCount(2);

    await app.trash.emptyButton().click();
    await dialog.getByRole('button', { name: 'Empty trash' }).click();
    await expect(app.trash.result()).toHaveText('Removed 2 items for good.');
    await expect(app.trash.empty()).toBeVisible();
    expect(lif.run(['trash', 'list', '--json']).trim()).toBe('[]');
  });

  test('Empty trash keeps an item deleted after the list was made', async ({ lif, app }) => {
    const a = await lif.create('Listed and confirmed');
    const b = await lif.create('Deleted while the dialog is open');
    lif.run(['delete', '-f', a]);
    await app.goto('/trash');
    await expect(app.trash.entries()).toHaveCount(1);
    await app.trash.emptyButton().click();
    await expect(app.trash.emptyDialog()).toContainText('1 item');

    // Another client deletes while the person decides; the dialog counted only the first.
    await new Promise((r) => setTimeout(r, 20));
    lif.run(['delete', '-f', b]);
    await app.trash.emptyDialog().getByRole('button', { name: 'Empty trash' }).click();
    await expect(app.trash.result()).toHaveText('Removed 1 item for good.');
    await expect(app.trash.entry('Deleted while the dialog is open')).toBeVisible();
    expect(JSON.parse(lif.run(['trash', 'list', '--json'])).map((e: { id: string }) => e.id)).toEqual([b]);
  });
});
