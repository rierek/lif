import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Complete and Scrap in the drawer: the server writes the status and the section text, the dialogs only collect what the person types.

const head = (dir: string) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf-8' }).trim();

/** Answers the next write of this operation with `reply` instead of sending it to the server. */
async function answerOnce(page: Page, operation: string, reply: { status?: number; body: object }) {
  let done = false;
  await page.route(/\/api\/graphql/, async (route) => {
    const request = route.request();
    if (!done && request.method() === 'POST' && request.postData()?.includes(`mutation ${operation}`)) {
      done = true;
      await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.body) });
    } else {
      await route.continue();
    }
  });
}

test.describe('complete and scrap', () => {
  test('Complete writes the status and the summary the core words, and the commit as a full SHA', async ({ lif, app }) => {
    const id = await lif.create('Close me', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.completeButton()).toBeEnabled();
    await expect(app.items.scrapButton()).toBeEnabled();

    await app.items.completeButton().click();
    const dialog = app.page.getByRole('dialog', { name: 'Complete item' });
    await expect(dialog.getByText('Added to the end of the description.')).toBeVisible();
    await expect(dialog.getByText('A git ref such as HEAD or a SHA.')).toBeVisible();
    await dialog.getByLabel('Summary').fill('All the work is done.');
    await dialog.getByLabel('Commit').fill('HEAD');
    await dialog.getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(dialog).toBeHidden();
    // The Complete button is gone; the focus goes to the drawer heading, whose first tabbable child is the title button.
    await expect(app.items.drawer().getByRole('heading', { name: 'Close me' }).getByRole('button', { name: 'Edit title' })).toBeFocused();

    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).toContain('## Summary of Changes\n\nAll the work is done.');
    expect(shown).toContain(head(lif.projectDir));
  });

  test('Complete asks for nothing: an empty dialog completes', async ({ lif, app }) => {
    const id = await lif.create('Plain close', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.completeButton().click();
    await app.page.getByRole('dialog', { name: 'Complete item' }).getByRole('button', { name: 'Complete', exact: true }).click();
    await expect(app.page.getByRole('dialog', { name: 'Complete item' })).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).not.toContain('Summary of Changes');
  });

  test('Scrap stays disabled while the trimmed reason is empty, then writes the reason section', async ({ lif, app }) => {
    const id = await lif.create('Drop me', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.scrapButton().click();
    const dialog = app.page.getByRole('dialog', { name: 'Scrap item' });
    const confirm = dialog.getByRole('button', { name: 'Scrap', exact: true });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Reason').fill('   ');
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel('Reason').fill('Not needed any more.');
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog).toBeHidden();

    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: scrapped');
    expect(shown).toContain('## Reason for Scrapping\n\nNot needed any more.');
  });

  test('an item in an archive status has no Complete and no Scrap', async ({ lif, app }) => {
    const open = await lif.create('Still open', { status: 'todo' });
    const done = await lif.create('Long done', { status: 'completed' });
    await app.goto(`/items?item=${open}`);
    await expect(app.items.actions()).toBeVisible();
    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawerTitle('Long done')).toBeVisible();
    await expect(app.items.actions()).toHaveCount(0);
  });

  test('a refusal keeps the dialog and the typed text and shows the server message', async ({ lif, app }) => {
    const id = await lif.create('Bad ref', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await app.items.completeButton().click();
    const dialog = app.page.getByRole('dialog', { name: 'Complete item' });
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
    await expect(app.items.completeButton()).toBeEnabled();

    await app.items.completeButton().click();
    const dialog = app.page.getByRole('dialog', { name: 'Complete item' });
    await dialog.getByLabel('Summary').fill('Kept text.');

    // The file changes while the dialog is open; the live row takes the new etag, but the dialog sends the one it was opened on.
    lif.run(['update', id, '--title', 'Contested again']);
    await expect(app.items.domRow('Contested again')).toBeVisible();
    await dialog.getByRole('button', { name: 'Complete', exact: true }).click();

    await expect(dialog.getByRole('alert')).toHaveText('This item changed on disk since you opened it.');
    await expect(dialog.getByLabel('Summary')).toHaveValue('Kept text.');
    expect(lif.run(['show', id])).toContain('status: todo');
    const anyway = dialog.getByRole('button', { name: 'Complete anyway' });
    await expect(anyway).toBeVisible();
    await anyway.click();
    await expect(dialog).toBeHidden();
    const shown = lif.run(['show', id]);
    expect(shown).toContain('status: completed');
    expect(shown).toContain('## Summary of Changes\n\nKept text.');
  });

  test('while the server refuses writes the buttons are disabled and say why', async ({ page, lif, app }) => {
    const id = await lif.create('Refused', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.completeButton()).toBeEnabled();
    await answerOnce(page, 'ScrapItem', { status: 403, body: { errors: [{ message: 'forbidden' }] } });

    await app.items.scrapButton().click();
    const dialog = page.getByRole('dialog', { name: 'Scrap item' });
    await dialog.getByLabel('Reason').fill('Because.');
    await dialog.getByRole('button', { name: 'Scrap', exact: true }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await expect(app.items.completeButton()).toHaveAttribute('aria-disabled', 'true');
    await expect(app.items.scrapButton()).toHaveAttribute('aria-disabled', 'true');
    await expect(app.items.scrapButton()).toHaveAttribute('title', 'The server refuses changes.');
  });
});
