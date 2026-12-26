import { metaOf } from './pages';
import { test, expect } from './app';

// The tags in the edit form: pills with Remove and Add tag over every tag of the live rows, written as the difference on Save.

const tagsOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']).match(/^tags:\n((?: {4}- .*\n?)*)/m)?.[1].match(/- (.*)/g)?.map((line) => line.slice(2)) ?? [];

test.describe('tag picker', () => {
  test('offers the tags of the live rows sorted by name and Create for a new one; Save writes only the difference', async ({ page, lif, app }) => {
    const id = await lif.create('Tag subject', { tags: ['beta', 'zeta'] });
    await lif.create('Tag other', { tags: ['gamma', 'alpha'] });
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    await expect(app.edit.tagChip('beta')).toBeVisible();
    await app.edit.addTag().click();
    await app.edit.tagField().click();
    await expect(page.getByRole('option')).toHaveText(['alpha', 'gamma']);
    await page.keyboard.type('delta');
    await expect(page.getByRole('option')).toHaveText(['Create "delta"']);
    await page.keyboard.press('Enter');
    await expect(app.edit.tagChip('delta')).toBeVisible();
    await page.keyboard.press('Escape'); // closes the field, not the form
    await expect(app.edit.form()).toBeVisible();
    await app.edit.removeTag('zeta').click();
    const writes: string[] = [];
    page.on('request', (request) => {
      if ((request.postData() ?? '').includes('mutation UpdateItem')) writes.push(request.postData()!);
    });
    await app.edit.save().click();
    await expect.poll(tagsOf(lif, id)).toEqual(['beta', 'delta']);
    expect(JSON.parse(writes[0]!).variables.input).toMatchObject({ addTags: ['delta'], removeTags: ['zeta'] });
    expect(metaOf(lif, id)()).toContain('title: Tag subject');
  });

  test('three tags added quickly are all in the file', async ({ page, lif, app }) => {
    const id = await lif.create('Tag quick');
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    await app.edit.addTag().click();
    for (const tag of ['one', 'two', 'three']) {
      await page.keyboard.type(tag);
      await page.keyboard.press('Enter');
      await expect(app.edit.tagChip(tag)).toBeVisible();
    }
    await app.edit.save().click();
    await expect.poll(tagsOf(lif, id)).toEqual(['one', 'three', 'two']);
    await expect(app.edit.notice()).toBeHidden();
  });

  test('a tag the server refuses shows its message; the form keeps the chip to correct', async ({ page, lif, app }) => {
    const id = await lif.create('Tag refused');
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    await app.edit.addTag().click();
    await page.keyboard.type('Upper');
    await page.keyboard.press('Enter');
    await app.edit.save().click();
    await expect(app.items.drawer()).toContainText('Upper');
    await expect(app.edit.tagChip('Upper')).toBeVisible();
    expect(tagsOf(lif, id)()).toEqual([]);
    await app.edit.removeTag('Upper').click();
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
  });
});
