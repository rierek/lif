import { test, expect } from './app';

test('the help dialog shows the licences of what ships, readable and with a way back', async ({ app, page }) => {
  await app.goto('/items');
  await page.getByRole('button', { name: 'Keys and legend (?)' }).click();
  const help = page.getByRole('dialog', { name: 'Keys and legend' });

  const answer = page.waitForResponse((r) => r.url().endsWith('/licences.txt'));
  await help.getByRole('button', { name: 'Licences' }).click();
  // Tools read the file at its address, as plain text.
  expect((await answer).headers()['content-type']).toBe('text/plain; charset=utf-8');

  // A package of the first load, one that only a late chunk uses, one that a source map names, one that only the reviewed list knows, and the font.
  const shown = page.getByRole('dialog', { name: 'Licences' });
  for (const name of ['react-dom ', 'mermaid ', 'langium ', 'fmin ', 'heap ', '@fontsource-variable/geist ']) await expect(shown).toContainText(name);
  await expect(shown).toContainText('SIL OPEN FONT LICENSE');
  // In the app, not in a page of its own, and no wider than the screen.
  expect(page.context().pages()).toHaveLength(1);
  const sideways = await shown.evaluate((dialog) => [...dialog.querySelectorAll('*')].filter((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflowX === 'auto').length);
  expect(sideways).toBe(0);
  await shown.getByRole('button', { name: 'Back to keys and legend' }).click();
  const licences = help.getByRole('button', { name: 'Licences' });
  await expect(licences).toBeFocused();
  // As wide as its word, not as the dialog.
  expect((await licences.boundingBox())!.width).toBeLessThan(100);
});
