import { execFileSync } from 'node:child_process';
import { answerWrites } from './pages';
import { test, expect } from './app';

// Complete and Scrap from the item menu of the drawer and of a row: the server writes the status and the section text, the dialogs only
// collect what the person types.

const head = (dir: string) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf-8' }).trim();

test.describe('complete and scrap', () => {
  test('Complete from the drawer menu writes the status, the summary and the commit as a full SHA', async ({ lif, app }) => {
    const id = await lif.create('Close me', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await expect(app.page.getByRole('menuitem')).toHaveText(['Show in Roadmap', 'Complete', 'Scrap', 'Move', 'Move to parent…a', 'Copy', 'Delete']);
    await app.items.menuEntry('Complete').click();
    const dialog = app.edit.closeDialog('Complete');
    await expect(dialog.getByText('Added to the end of the description.')).toBeVisible();
    await expect(dialog.getByText('A git ref such as HEAD or a SHA.')).toBeVisible();
    await dialog.getByLabel('Summary').fill('All the work is done.');
    await dialog.getByLabel('Commit').fill('HEAD');
    await dialog.getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(dialog).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).toContain('## Summary of Changes\n\nAll the work is done.');
    expect(shown).toContain(head(lif.projectDir));
  });

  for (const { kind, label, status, heading } of [
    { kind: 'Complete', label: 'Summary', status: 'completed', heading: '## Summary of Changes' },
    { kind: 'Scrap', label: 'Reason', status: 'scrapped', heading: '## Reason for Scrapping' }
  ] as const) {
    test(`${kind} whose answer gets lost takes no second ${label.toLowerCase()}`, async ({ page, lif, app }) => {
      await answerWrites(page, `${kind}Item`, async (route) => {
        await route.fetch(); // the server writes; the answer never arrives
        await route.abort('failed');
      });
      const id = await lif.create('Lost answer', { status: 'todo' });
      await app.goto(`/items?item=${id}`);
      await app.items.drawerMenu().click();
      await app.items.menuEntry(kind).click();
      const dialog = app.edit.closeDialog(kind);
      await dialog.getByLabel(label).fill('Once.');
      await dialog.getByRole('button', { name: kind, exact: true }).click();
      await expect(dialog.getByTestId('close-alert')).toHaveText(`This item is already ${status}.`);
      await expect(dialog.getByRole('button', { name: kind, exact: true })).toBeDisabled();
      await expect(dialog.getByRole('button', { name: `${kind} anyway` })).toHaveCount(0);
      expect(lif.run(['show', id]).split(heading)).toHaveLength(2);
      // The alert comes with the live push, maybe before `route.fetch` has its answer; the teardown of `app` would close the proxy under it.
      await page.unrouteAll({ behavior: 'wait' });
    });
  }

  test('Complete from the row menu asks for nothing: an empty dialog completes', async ({ lif, app }) => {
    const id = await lif.create('Plain close', { status: 'todo' });
    await app.goto('/items');
    await app.items.rowMenu('Plain close').click();
    await app.items.menuEntry('Complete').click();
    await app.edit.closeDialog('Complete').getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(app.edit.closeDialog('Complete')).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).not.toContain('Summary of Changes');
  });

  test('Scrap stays off while the trimmed reason is empty, then writes the reason section', async ({ lif, app }) => {
    const id = await lif.create('Drop me', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Scrap').click();
    const dialog = app.edit.closeDialog('Scrap');
    const confirm = dialog.getByRole('button', { name: 'Scrap', exact: true });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Reason').fill('   ');
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Reason').fill('Not needed any more.');
    await confirm.click();
    await expect(dialog).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: scrapped');
    expect(shown).toContain('## Reason for Scrapping\n\nNot needed any more.');
  });

  test('an item in an archive status has no Complete and no Scrap', async ({ lif, app }) => {
    await lif.create('Long done', { status: 'completed' });
    await app.goto('/items');
    await app.items.rowMenu('Long done').click();
    await expect(app.page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
    await expect(app.page.getByRole('menuitem', { name: 'Complete' })).toHaveCount(0);
    await expect(app.page.getByRole('menuitem', { name: 'Scrap' })).toHaveCount(0);
  });

  test('a refusal keeps the dialog and the typed text and shows the server message', async ({ lif, app }) => {
    const id = await lif.create('Bad ref', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Complete').click();
    const dialog = app.edit.closeDialog('Complete');
    await dialog.getByLabel('Summary').fill('Typed text.');
    await dialog.getByLabel('Commit').fill('no-such-ref');
    await dialog.getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('does not resolve to a commit');
    await expect(dialog.getByLabel('Summary')).toHaveValue('Typed text.');
    expect(lif.run(['show', id])).toContain('status: todo');
  });

  test('a conflict keeps the text, relabels the button, and sends again with the newest etag', async ({ lif, app }) => {
    const id = await lif.create('Contested', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Complete').click();
    const dialog = app.edit.closeDialog('Complete');
    await dialog.getByLabel('Summary').fill('Kept text.');
    // The file changes while the dialog is open; the dialog sends the etag it was opened on.
    lif.run(['update', id, '--title', 'Contested again']);
    await expect(app.items.domRow('Contested again')).toBeVisible();
    await dialog.getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(dialog.getByRole('alert')).toHaveText('This item changed on disk since you opened it.');
    await expect(dialog.getByLabel('Summary')).toHaveValue('Kept text.');
    expect(lif.run(['show', id])).toContain('status: todo');
    await dialog.getByRole('button', { name: 'Complete anyway' }).click();
    await expect(dialog).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).toContain('## Summary of Changes\n\nKept text.');
  });

  test('while the server refuses writes Complete and Scrap are off and say why', async ({ page, lif, app }) => {
    const id = await lif.create('Refused', { status: 'todo' });
    await answerWrites(page, 'ScrapItem', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) }));
    await app.goto(`/items?item=${id}`);
    await app.items.drawerMenu().click();
    await app.items.menuEntry('Scrap').click();
    const dialog = app.edit.closeDialog('Scrap');
    await dialog.getByLabel('Reason').fill('Because.');
    await dialog.getByRole('button', { name: 'Scrap', exact: true }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await app.items.drawerMenu().click();
    for (const name of ['Complete', 'Scrap']) {
      const entry = app.items.menuEntry(name);
      await expect(entry).toBeDisabled();
      await expect(entry).toContainText('The server refuses changes.');
    }
  });

  test('while the form of the item holds changes, Complete and Scrap of its row menu are off and say why', async ({ lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'the list is behind the modal sheet');
    const id = await lif.create('Form open', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    await app.edit.title().fill('Form open, changed');
    // The form stands at the whole width: the list comes back with Collapse.
    await app.items.drawer().getByRole('button', { name: 'Collapse' }).click();
    await app.items.rowMenu('Form open').click();
    for (const name of ['Complete', 'Scrap']) {
      const entry = app.items.menuEntry(name);
      await expect(entry).toBeDisabled();
      await expect(entry).toContainText('Save or cancel the changes of the form first.');
    }
    await expect(app.items.menuEntry('Delete')).toBeEnabled();
  });
});
