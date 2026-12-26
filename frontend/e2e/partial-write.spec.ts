import { chmodSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './app';

// A write that is done while a link cannot be removed from another file (`PARTIAL_WRITE`): the file of that item is read-only.

const lock = (lifPath: string, id: string) => chmodSync(join(lifPath, readdirSync(lifPath).find((name) => name.startsWith(`${id}--`))!), 0o444);

test.describe('a write done in part', () => {
  test('the form saves, says what failed, and takes its own write for no conflict', async ({ lif, app }) => {
    const id = await lif.create('Waits here', { status: 'todo' });
    const other = await lif.create('Declares the link', { status: 'todo' });
    lif.run(['update', other, '--blocking', id]);
    lock(lif.lifPath, other);
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    await app.edit.form().getByRole('button', { name: 'Remove link to Declares the link' }).click();
    await app.edit.save().click();

    await expect(app.page.getByText('is written, but removing its link from the other file failed')).toBeVisible();
    await expect(app.page.getByText('Saved, but a later step failed.')).toBeVisible();
    await expect(app.page.getByTestId('conflict-banner')).toHaveCount(0);
    // Nothing is left unsaved: Cancel leaves without a question.
    await app.edit.form().getByRole('button', { name: 'Cancel' }).click();
    await expect(app.edit.form()).toHaveCount(0);
  });

  test('a delete closes its dialog and keeps the message', async ({ lif, app }) => {
    const id = await lif.create('Goes away', { status: 'todo' });
    const other = await lif.create('Still links', { status: 'todo' });
    lif.run(['update', other, '--blocked-by', id]);
    lock(lif.lifPath, other);
    await app.goto('/items');
    await app.items.rowMenu('Goes away').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();

    await expect(app.items.deleteDialog()).toHaveCount(0);
    await expect(app.page.getByText('is in the trash, but not every link to it could be removed')).toBeVisible();
    await expect(app.items.domRow('Goes away')).toHaveCount(0);
    // The focus goes to the list, as after any delete.
    await expect.poll(() => app.page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  });
});
