import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The parent of the open item: Change parent finds a valid parent among 300 items by typing; Remove parent clears it.

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

/** Seeds the item to move, two epics, a task that is no valid parent and 300 more tasks. Returns the ids. */
async function seed(lif: Parameters<Parameters<typeof test>[2]>[0]['lif']) {
  const child = await lif.create('Picker child', { type: 'task' });
  const alpha = await lif.create('Alpha rollout epic', { type: 'epic' });
  const beta = await lif.create('Beta rollout epic', { type: 'epic' });
  await lif.create('Rollout task', { type: 'task' });
  lif.writeItems(300);
  await lif.waitCount(304);
  return { child, alpha, beta };
}

const refuseUpdates = (page: Page, message: string) =>
  page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    async (route) => {
      if (route.request().method() === 'POST' && /UpdateItem/.test(route.request().postData() ?? '')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: null, errors: [{ message, extensions: { code: 'VALIDATION_ERROR' } }] })
        });
      } else await route.fallback();
    }
  );

test.describe('parent picker', () => {
  test('finds an eligible parent by part of a title or of an ID, never a wrong-type item, and says what it leaves out', async ({ page, lif, app }) => {
    const { child, beta } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    const drawer = app.items.drawer();
    await expect(drawer.getByTestId('parent')).toContainText('No parent');
    await drawer.getByRole('button', { name: 'Change parent' }).click();
    const input = drawer.getByRole('combobox', { name: 'New parent' });
    await input.fill('rollout');
    const options = page.getByRole('option');
    await expect(options).toHaveCount(2);
    await expect(options.filter({ hasText: 'Alpha rollout epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Beta rollout epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Rollout task' })).toHaveCount(0);
    await expect(options.filter({ hasText: beta })).toBeVisible(); // the ID shows in the option

    await input.fill(beta.slice(-4));
    await expect(options.filter({ hasText: 'Beta rollout epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Alpha rollout epic' })).toHaveCount(0);

    await expect(drawer.getByTestId('picker-scope')).toContainText('Shows: epic');
    await expect(drawer.getByTestId('picker-scope')).toContainText('Not shown: 302 items that cannot hold this item');
    // An open list hides the page from assistive technology; the note is still the description of the input.
    await expect(input).toHaveAccessibleDescription(/Shows: epic\. Not shown: 302 items/);
  });

  test('a pick sets the parent in the file; Remove parent clears it', async ({ page, lif, app }) => {
    const { child, alpha } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    const drawer = app.items.drawer();
    await drawer.getByRole('button', { name: 'Change parent' }).click();
    await drawer.getByRole('combobox', { name: 'New parent' }).fill('alpha');
    await page.getByRole('option', { name: /Alpha rollout epic/ }).click();
    await expect(drawer.getByTestId('parent')).toContainText('Alpha rollout epic');
    await expect.poll(metaOf(lif, child)).toContain(`parent: ${alpha}`);

    await drawer.getByRole('button', { name: 'Remove parent' }).click();
    await expect(drawer.getByTestId('parent')).toContainText('No parent');
    await expect.poll(metaOf(lif, child)).not.toContain('parent:');
  });

  test('works by keyboard alone: type, arrow, Enter picks; Escape closes the list and keeps the drawer', async ({ page, lif, app }) => {
    const { child } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    const drawer = app.items.drawer();
    await drawer.getByRole('button', { name: 'Change parent' }).focus();
    await page.keyboard.press('Enter');
    const input = drawer.getByRole('combobox', { name: 'New parent' });
    await expect(input).toBeFocused(); // the picker takes focus when it opens
    await page.keyboard.type('rollout');
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(drawer).toBeVisible();
    await page.keyboard.press('ArrowDown'); // opens the list again
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(drawer.getByTestId('parent')).toContainText('rollout epic');
    await expect.poll(metaOf(lif, child)).toMatch(/parent: \S+/);
    await expect(drawer.getByRole('button', { name: 'Change parent' })).toBeFocused(); // the picker is gone; focus did not fall to the page
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('button', { name: 'Remove parent' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(drawer.getByTestId('parent')).toContainText('No parent');
    await expect(drawer.getByRole('button', { name: 'Change parent' })).toBeFocused(); // Remove parent went away with the parent
    await page.keyboard.press('Enter');
    await expect(input).toBeFocused();
    await page.getByRole('button', { name: 'Cancel' }).focus();
    await page.keyboard.press('Enter');
    await expect(drawer.getByRole('button', { name: 'Change parent' })).toBeFocused();
  });

  test('a refused write shows the server message and keeps the stored parent', async ({ page, lif, app }) => {
    const { child } = await seed(lif);
    await refuseUpdates(page, 'parent is not allowed here');
    await app.goto(`/items?item=${child}`);
    const drawer = app.items.drawer();
    await drawer.getByRole('button', { name: 'Change parent' }).click();
    await drawer.getByRole('combobox', { name: 'New parent' }).fill('beta');
    await page.getByRole('option', { name: /Beta rollout epic/ }).click();
    await expect(app.edit.notice()).toContainText('parent is not allowed here');
    await expect(drawer.getByTestId('parent')).toContainText('No parent');
    expect(metaOf(lif, child)()).not.toContain('parent:');
  });
});
