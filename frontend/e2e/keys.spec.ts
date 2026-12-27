import { expect, test } from './app';
import { ItemToolbarPage } from './pages';

/** The keys of the app that work everywhere (beans-tuno): `?` and, with it, what keeps a single key from running. */

test.describe('keys', () => {
  test('`?` opens the legend and keys on every page, also beside an open item', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    const help = page.getByRole('dialog', { name: 'Keys and legend' });
    for (const url of ['/items', '/trash']) {
      await app.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.keyboard.press('?');
      await expect(help).toBeVisible();
      await expect(help.getByRole('region', { name: 'Keys everywhere' })).toContainText('Keys and legend');
      await page.keyboard.press('Escape');
      await expect(help).toBeHidden();
    }
    await app.goto('/items');
    await page.getByRole('row', { name: /Alpha/ }).click();
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('?');
    await expect(help).toBeVisible();
  });

  test('`?` is a character in the search field and in the edit form', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    const help = page.getByRole('dialog', { name: 'Keys and legend' });
    const search = await new ItemToolbarPage(page).openSearch();
    await search.pressSequentially('a?');
    await expect(search).toHaveValue('a?');
    await expect(help).toBeHidden();
    await search.fill('');
    await page.getByRole('row', { name: /Alpha/ }).click();
    await page.getByRole('button', { name: 'Edit item', exact: true }).click();
    // The drawer form is the other place of free text (the Markdown editor is not part of it yet).
    const title = page.getByRole('form', { name: 'Edit item' }).getByRole('textbox', { name: 'Title' });
    await title.fill('why');
    await title.press('?');
    await expect(title).toHaveValue('why?');
    await expect(help).toBeHidden();
  });
});
