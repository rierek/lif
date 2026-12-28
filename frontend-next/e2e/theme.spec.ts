import { test, expect } from './app';

test.describe('theme control', () => {
  test('is reachable and switches the theme without a reload', async ({ page, app }) => {
    await app.goto('/items');
    await expect(app.theme.settings()).toBeVisible();
    await page.evaluate(() => ((window as unknown as { kept: number }).kept = 1));

    await app.theme.choose('Dark');
    await expect.poll(app.theme.isDark).toBe(true);
    expect(await app.theme.lightness()).toBeLessThan(0.3);

    await app.theme.choose('Light');
    await expect.poll(app.theme.isDark).toBe(false);
    expect(await app.theme.lightness()).toBeGreaterThan(0.7);

    expect(await page.evaluate(() => (window as unknown as { kept: number }).kept)).toBe(1);
  });

  test('paints the stored choice at DOMContentLoaded, before the app runs', async ({ page, app }, testInfo) => {
    await app.goto('/items');
    await app.theme.choose('Dark');
    await expect.poll(app.theme.isDark).toBe(true);

    // Without the app script only the inline script of index.html can have set the theme.
    await page.route(/\.js(\?|$)/, (route) => route.abort());
    await page.goto(app.url('/items'), { waitUntil: 'domcontentloaded' });
    await testInfo.attach('dom-content-loaded.png', { body: await page.screenshot(), contentType: 'image/png' });
    expect(await app.theme.isDark()).toBe(true);
    expect(await app.theme.lightness()).toBeLessThan(0.3);
  });

  test('keeps the choice over a reload', async ({ page, app }) => {
    await app.goto('/items');
    await app.theme.choose('Dark');
    await page.reload();
    expect(await app.theme.isDark()).toBe(true);
    await app.theme.settings().click();
    await expect(app.theme.option('Dark')).toHaveAttribute('aria-checked', 'true');
  });

  test('follows the emulated colour scheme while the choice is system', async ({ page, app }) => {
    for (const scheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await app.goto('/items');
      await app.theme.settings().click();
      await expect(app.theme.option('System')).toHaveAttribute('aria-checked', 'true');
      await page.keyboard.press('Escape');
      expect(await app.theme.isDark()).toBe(scheme === 'dark');
    }

    // A change of the system scheme with the page open follows too.
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(app.theme.isDark).toBe(true);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(app.theme.isDark).toBe(false);
  });

  test('a stored light or dark choice wins over the emulated scheme', async ({ page, app }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await app.goto('/items');
    await app.theme.choose('Light');
    await page.reload();
    expect(await app.theme.isDark()).toBe(false);
  });
});

test.describe('coloured type icons', () => {
  test('off draws every type icon in the text colour, and a reload keeps the choice', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'the phone table has no type column');
    await lif.create('Coloured type', { status: 'todo', type: 'task' });
    await app.goto('/items');
    const glyph = page.getByTestId('type').first();
    const differsFromText = () => glyph.evaluate((g) => getComputedStyle(g).color !== getComputedStyle(g.parentElement!).color);
    await expect(glyph).toBeVisible();
    expect(await differsFromText()).toBe(true);

    await app.theme.settings().click();
    await page.getByRole('menuitemcheckbox', { name: 'Coloured type icons' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(differsFromText).toBe(false);

    await page.reload();
    await expect(page.getByTestId('type').first()).toBeVisible();
    expect(await differsFromText()).toBe(false);

    await app.theme.settings().click();
    await page.getByRole('menuitemcheckbox', { name: 'Coloured type icons' }).click();
    await page.keyboard.press('Escape');
    await expect.poll(differsFromText).toBe(true);
  });
});

test('the theme colour of the browser follows the choice made in the app', async ({ page, app }) => {
  // The browser takes the first tag whose media matches.
  const colour = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].find((meta) => matchMedia(meta.media).matches)?.content);
  await page.emulateMedia({ colorScheme: 'light' });
  await app.goto('/items');
  await expect.poll(colour).toBe('#ffffff');
  await app.theme.choose('Dark');
  await expect.poll(colour).toBe('#11161d');
  await page.emulateMedia({ colorScheme: 'dark' });
  await app.theme.choose('Light');
  await expect.poll(colour).toBe('#ffffff');
  await app.theme.choose('System');
  await expect.poll(colour).toBe('#11161d');
});
