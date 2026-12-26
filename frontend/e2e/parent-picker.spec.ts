import { answerWrites, metaOf, refusal } from './pages';
import { test, expect } from './app';

// The Parent row of the edit form: Change finds a valid parent among 300 items by typing, create-new makes one on Save, Remove clears it.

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

test.describe('parent picker', () => {
  test('finds an eligible parent by part of a title or of an ID, never a wrong-type item, and says what it leaves out', async ({ page, lif, app }) => {
    const { child, beta } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    await app.edit.pencil().click();
    await expect(app.edit.parentField()).toContainText('No parent');
    await app.edit.changeParent().click();
    await expect(app.edit.parentInput()).toBeFocused();
    await app.edit.parentInput().fill('rollout');
    // The items; the list also offers to create the typed text.
    const options = page.getByRole('option').filter({ hasNotText: 'Create' });
    await expect(options).toHaveCount(2);
    await expect(options.filter({ hasText: 'Rollout task' })).toHaveCount(0);
    await expect(options.filter({ hasText: beta })).toBeVisible();
    await app.edit.parentInput().fill(beta.slice(-4));
    await expect(options.filter({ hasText: 'Beta rollout epic' })).toBeVisible();
    await expect(options.filter({ hasText: 'Alpha rollout epic' })).toHaveCount(0);
    await expect(app.edit.pickerScope()).toContainText('Shows: epic');
    await expect(app.edit.pickerScope()).toContainText('Not shown: 302 items that cannot hold this item');
    await expect(app.edit.parentInput()).toHaveAccessibleDescription(/Shows: epic\. Not shown: 302 items/);
  });

  test('a pick and Save set the parent in the file; Remove and Save clear it', async ({ page, lif, app }) => {
    const { child, alpha } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    await app.edit.pencil().click();
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('alpha');
    await page.getByRole('option', { name: /Alpha rollout epic/ }).click();
    await expect(app.edit.parentField()).toContainText('Alpha rollout epic');
    await expect(app.edit.changeParent()).toBeFocused();
    await app.edit.save().click();
    await expect.poll(metaOf(lif, child)).toContain(`parent: ${alpha}`);
    await app.edit.pencil().click();
    await app.edit.removeParent().click();
    await expect(app.edit.parentField()).toContainText('No parent');
    await app.edit.save().click();
    await expect.poll(metaOf(lif, child)).not.toContain('parent:');
  });

  test('a new parent is created on Save, of the first eligible type, and holds the item', async ({ page, lif, app }) => {
    const { child } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    await app.edit.pencil().click();
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('Fresh parent');
    await page.getByRole('option', { name: /Create “Fresh parent” as epic/ }).click();
    await expect(app.edit.parentField()).toContainText('new epic, created on Save');
    await app.edit.save().click();
    await expect.poll(metaOf(lif, child)).toMatch(/parent: \S+/);
    const parent = /parent: (\S+)/.exec(metaOf(lif, child)())![1]!;
    expect(lif.run(['show', parent, '--meta'])).toContain('title: Fresh parent');
  });

  test('works by keyboard alone: type, arrow, Enter picks; Escape closes the list, then the search', async ({ page, lif, app }) => {
    const { child } = await seed(lif);
    await app.goto(`/items?item=${child}`);
    await app.edit.pencil().click();
    await app.edit.changeParent().focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.parentInput()).toBeFocused();
    await page.keyboard.type('rollout');
    const items = page.getByRole('option').filter({ hasNotText: 'Create' });
    await expect(items).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(app.edit.parentInput()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(items).toHaveCount(2);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(app.edit.parentField()).toContainText('rollout epic');
    await expect(app.edit.changeParent()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(app.edit.parentInput()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(app.edit.parentInput()).toBeHidden();
    await expect(app.edit.changeParent()).toBeFocused();
    await expect(app.edit.form()).toBeVisible();
  });

  test('a refused write shows the server message; the form keeps the picked parent, the file the stored one', async ({ page, lif, app }) => {
    const { child } = await seed(lif);
    await answerWrites(page, 'UpdateItem', refusal('parent is not allowed here'));
    await app.goto(`/items?item=${child}`);
    await app.edit.pencil().click();
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('beta');
    await page.getByRole('option', { name: /Beta rollout epic/ }).click();
    await app.edit.save().click();
    await expect(app.items.drawer()).toContainText('parent is not allowed here');
    await expect(app.edit.parentField()).toContainText('Beta rollout epic');
    expect(metaOf(lif, child)()).not.toContain('parent:');
  });
});
