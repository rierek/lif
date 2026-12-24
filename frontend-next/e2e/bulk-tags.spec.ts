import { test, expect } from './app';

// Add and remove a tag on the checked rows (desk only).

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

test.describe('bulk tags', () => {
  test('Add tag offers the tags of every live row with a count and adds to the rows that lack it', async ({ lif, app }) => {
    const a = await lif.create('Tg A', { tags: ['alpha'] });
    const b = await lif.create('Tg B', { tags: ['beta'] });
    const c = await lif.create('Tg C');
    await app.goto('/items');
    await app.bulk.box('Tg A').check();
    await app.bulk.box('Tg C').check();
    await app.bulk.action('Tags').click();
    await app.bulk.tagField().click();
    // "beta" is on a row that is not checked; the counts are of the checked rows.
    await expect(app.bulk.tagOption('alpha')).toContainText('changes 1 · already 1');
    await expect(app.bulk.tagOption('beta')).toHaveText(/^beta\s*changes 2$/);
    await app.bulk.tagOption('beta').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).toMatch(/beta/);
    await expect.poll(metaOf(lif, c)).toMatch(/beta/);
    expect(metaOf(lif, b)()).toMatch(/beta/);
    await expect(app.bulk.count()).toHaveText('2 selected');
  });

  test('a new tag is created on the checked rows from the typed text', async ({ lif, app }) => {
    const a = await lif.create('Tn A');
    const b = await lif.create('Tn B', { tags: ['fresh'] });
    await app.goto('/items');
    await app.bulk.box('Tn A').check();
    await app.bulk.box('Tn B').check();
    await app.bulk.action('Tags').click();
    await app.bulk.tagField().fill('fresh');
    await expect(app.bulk.tagOption('fresh')).toContainText('changes 1 · already 1');
    await app.bulk.tagField().fill('brand-new');
    await app.bulk.option(/^Add “brand-new” as a new tag · changes 2$/).click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).toMatch(/brand-new/);
    await expect.poll(metaOf(lif, b)).toMatch(/brand-new/);
  });

  test('Remove tag offers the tags of the checked rows only and removes from the rows that have it', async ({ lif, app }) => {
    const a = await lif.create('Tr A', { tags: ['one', 'two'] });
    const b = await lif.create('Tr B', { tags: ['two'] });
    const c = await lif.create('Tr C', { tags: ['three'] });
    await app.goto('/items');
    await app.bulk.box('Tr A').check();
    await app.bulk.box('Tr B').check();
    await app.bulk.action('Tags').click();
    await expect(app.bulk.removeTag('three')).toHaveCount(0);
    // The number is how many checked items have the tag.
    await expect(app.bulk.removeTag('one')).toHaveText(/one\s*on 1 item/);
    await expect(app.bulk.removeTag('two')).toHaveText(/two\s*on 2 items/);
    await app.bulk.removeTag('two').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).not.toMatch(/two/);
    await expect.poll(metaOf(lif, b)).not.toMatch(/two/);
    expect(metaOf(lif, a)()).toMatch(/one/);
    expect(metaOf(lif, c)()).toMatch(/three/);
  });

  test('a tag the server refuses is reported with its message and nothing is written', async ({ lif, app }) => {
    const a = await lif.create('Tu A');
    await lif.create('Tu B');
    await app.goto('/items');
    await app.bulk.box('Tu A').check();
    await app.bulk.box('Tu B').check();
    await app.bulk.action('Tags').click();
    await app.bulk.tagField().fill('UPPER');
    await app.bulk.option(/^Add “UPPER” as a new tag/).click();
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    // Both are refused for the same reason: it is said once.
    await expect(app.bulk.shared()).toContainText(/Refused for these 2 items: .*tag/i);
    expect(metaOf(lif, a)()).not.toMatch(/UPPER/i);
  });

  test('the Tags menu is off with the reason while the server refuses changes', async ({ page, lif, app }) => {
    await lif.create('To A');
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      (route) =>
        route.request().method() === 'POST' && /UpdateItems/.test(route.request().postData() ?? '')
          ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) })
          : route.fallback()
    );
    await app.goto('/items');
    await app.bulk.box('To A').check();
    await app.bulk.action('Tags').click();
    await app.bulk.tagField().fill('x');
    await app.bulk.option(/^Add “x” as a new tag/).click();
    await expect(app.bulk.action('Tags')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.bulk.bar().getByTestId('bulk-blocked')).toContainText('refuses changes');
  });
});
