import { test, expect } from './app';

// The tags of the open drawer: the combobox over every tag of the live rows, one write per change, a refused tag.

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);
const tagsOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']).match(/^tags:\n((?: {4}- .*\n?)*)/m)?.[1].match(/- (.*)/g)?.map((line) => line.slice(2)) ?? [];

test.describe('tag picker', () => {
  test('offers every tag of the live rows sorted by name and Create for a new one; picks and removals reach the file', async ({ page, lif, app }) => {
    const id = await lif.create('Tag subject', { tags: ['beta'] });
    await lif.create('Tag other', { tags: ['gamma', 'alpha'] });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Tag subject')).toBeVisible();

    await expect(app.edit.tagChip('beta')).toBeVisible();
    await app.edit.tags().click();
    await expect(app.edit.tagOption(/./)).toHaveText(['alpha', 'beta', 'gamma']);
    await page.keyboard.type('delta');
    await expect(app.edit.tagOption(/./)).toHaveText(['Create "delta"']);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');

    await app.edit.tagOption('gamma').click();
    await expect(app.edit.tagChip('gamma')).toBeVisible();
    await expect.poll(tagsOf(lif, id)).toEqual(['beta', 'gamma']);

    await page.keyboard.press('Escape'); // closes the list, not the drawer
    await expect(app.edit.tagOption('gamma')).toBeHidden();
    await expect(app.items.drawer()).toBeVisible();
    await app.edit.tagChip('beta').click();
    await expect(app.edit.tagChip('beta')).toBeHidden();
    await expect.poll(tagsOf(lif, id)).toEqual(['gamma']);
    expect(metaOf(lif, id)()).toContain('title: Tag subject');
  });

  test('three tags added quickly are all in the file', async ({ page, lif, app }) => {
    const id = await lif.create('Tag quick');
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Tag quick')).toBeVisible();
    await app.edit.tags().click();
    for (const tag of ['one', 'two', 'three']) {
      await page.keyboard.type(tag);
      await page.keyboard.press('Enter');
    }
    await expect.poll(tagsOf(lif, id)).toEqual(['one', 'three', 'two']);
    for (const tag of ['one', 'two', 'three']) await expect(app.edit.tagChip(tag)).toBeVisible();
    await expect(app.edit.notice()).toBeHidden();
  });

  test('a tag the server refuses shows its message and the chip goes', async ({ page, lif, app }) => {
    const id = await lif.create('Tag refused');
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Tag refused')).toBeVisible();
    await app.edit.tags().click();
    await page.keyboard.type('Upper');
    await page.keyboard.press('Enter');
    await expect(app.edit.notice()).toBeVisible();
    await expect(app.edit.notice()).toContainText('invalid tag "Upper"');
    await expect(app.edit.tagChip('Upper')).toBeHidden();
    expect(tagsOf(lif, id)()).toEqual([]);
  });
});
