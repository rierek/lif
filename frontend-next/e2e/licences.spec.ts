import { test, expect } from './app';

test('the help dialog opens the licences of what ships', async ({ app, page }) => {
  await app.goto('/items');
  await page.getByRole('button', { name: 'Help (?)' }).click();
  const link = page.getByRole('dialog', { name: 'Legend and keys' }).getByRole('link', { name: 'Licences' });

  const answer = page.context().waitForEvent('response', (r) => r.url().endsWith('/licences.txt'));
  const opened = page.waitForEvent('popup');
  await link.click();
  expect((await answer).headers()['content-type']).toBe('text/plain; charset=utf-8');

  // A package of the first load, one that only a late chunk uses, one that a source map names, one that only the reviewed list knows, and the font.
  const text = (await opened).locator('body');
  for (const name of ['react-dom ', 'mermaid ', 'langium ', 'fmin ', 'heap ', '@fontsource-variable/geist ']) await expect(text).toContainText(name);
  await expect(text).toContainText('SIL OPEN FONT LICENSE');
});
