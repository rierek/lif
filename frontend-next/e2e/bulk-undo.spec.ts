import { test, expect } from './app';
import { answerBatchOnce } from './bulk';

// Undo of the last bulk change (desk only).

const GRID = '[role="grid"][aria-label="Items"]';

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

test.describe('bulk undo', () => {
  test('Undo sets the written rows back and goes away; it takes back only the last change', async ({ lif, app }) => {
    const a = await lif.create('Un A', { status: 'todo', priority: 'low' });
    const b = await lif.create('Un B', { status: 'draft' });
    await app.goto('/items');
    await expect(app.bulk.undo()).toHaveCount(0);
    for (const title of ['Un A', 'Un B']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    // The next change needs the etags the list push brings: wait until the rows show the first one.
    await expect(app.items.row('Un A')).toContainText('in-progress');
    await expect(app.items.row('Un B')).toContainText('in-progress');
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).toContain('priority: high');
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 2 items');
    await expect.poll(metaOf(lif, a)).toContain('priority: low');
    expect(metaOf(lif, a)()).toContain('status: in-progress');
    expect(metaOf(lif, b)()).not.toContain('priority: high');
    expect(metaOf(lif, b)()).toContain('status: in-progress');
    await expect(app.bulk.undo()).toHaveCount(0);
    await expect(app.bulk.count()).toHaveText('2 selected');
  });

  test('Clear removes Undo with the bar', async ({ lif, app }) => {
    await lif.create('Uc A', { status: 'todo' });
    await app.goto('/items');
    await app.bulk.box('Uc A').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.undo()).toBeVisible();
    await app.bulk.clear().click();
    await app.bulk.box('Uc A').check();
    await expect(app.bulk.undo()).toHaveCount(0);
  });

  test('Undo puts the old parent back with its order, and a link taken from the file of another item', async ({ page, lif, app }) => {
    const e1 = await lif.create('Up Epic one', { type: 'epic' });
    const e2 = await lif.create('Up Epic two', { type: 'epic' });
    const a = await lif.create('Up A', { type: 'task', parent: e1 });
    const b = await lif.create('Up B', { type: 'task', parent: e1 });
    lif.run(['order', b, '--first']);
    const orderOf = (meta: string) => /^order: .*$/m.exec(meta)?.[0] ?? '';
    const before = orderOf(metaOf(lif, b)());
    expect(before).not.toBe('');
    await app.goto('/items');
    for (const title of ['Up A', 'Up B']) await app.bulk.box(title).check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Epic two');
    await page.getByRole('option', { name: /Up Epic two/ }).click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, b)).toContain(`parent: ${e2}`);
    expect(orderOf(metaOf(lif, b)())).toBe('');
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 2 items');
    await expect.poll(metaOf(lif, b)).toContain(`parent: ${e1}`);
    expect(orderOf(metaOf(lif, b)())).toBe(before);
    expect(metaOf(lif, a)()).toContain(`parent: ${e1}`);
  });

  test('a link the change removed from the file of the other item comes back on the checked item', async ({ page, lif, app }) => {
    const a = await lif.create('Ul A');
    const x = await lif.create('Ul Blocker X', { blocking: a });
    await app.goto('/items');
    await app.bulk.box('Ul A').check();
    await app.bulk.action('Blocked by').click();
    await app.bulk.removeLinks('Blocked by').filter({ hasText: 'Ul Blocker X' }).click();
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, x)).not.toContain(a);
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 1 item');
    await expect.poll(metaOf(lif, a)).toContain(x);
  });

  test('an item that changed meanwhile: nothing is undone and the bar names it', async ({ lif, app }) => {
    const a = await lif.create('Uf A', { status: 'todo' });
    const b = await lif.create('Uf B', { status: 'todo' });
    await app.goto('/items');
    for (const title of ['Uf A', 'Uf B']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, b)).toContain('status: in-progress');
    // The server judges the etag against the item it has read; wait until it has read the edit.
    const etagOf = async () => (await lif.graphql<{ item: { etag: string } }>(`{ item(id: "${b}") { etag } }`)).item.etag;
    const etag = await etagOf();
    lif.run(['update', b, '--priority', 'high']);
    await expect.poll(etagOf).not.toBe(etag);
    await app.bulk.undo().click();
    await expect(app.bulk.problem()).toContainText('Nothing was undone.');
    await expect(app.bulk.problem()).toContainText('This item changed on disk since you opened it.');
    await expect(app.bulk.failures()).toHaveCount(1);
    await expect(app.bulk.failures()).toContainText('Uf B');
    expect(metaOf(lif, a)()).toContain('status: in-progress');
    expect(metaOf(lif, b)()).toContain('status: in-progress');
    await expect(app.bulk.undo()).toHaveCount(0);
    // Dismiss removes itself: the focus goes to the bar, not to the page.
    await app.bulk.problem().getByRole('button', { name: 'Dismiss' }).click();
    await expect(app.bulk.count()).toBeFocused();
  });

  test('the bar, its result and Undo stay when the change moves the checked rows out of the view', async ({ page, lif, app }) => {
    const a = await lif.create('Um A', { status: 'todo' });
    const b = await lif.create('Um B', { status: 'todo' });
    await app.goto('/items?f.status=todo');
    for (const title of ['Um A', 'Um B']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.box('Um A')).toHaveCount(0);
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    // With nothing checked the bar reads as the result only.
    await expect(app.bulk.count()).toHaveCount(0);
    await expect(app.bulk.undo()).toBeVisible();
    await expect(app.bulk.action('Status')).toHaveCount(0);
    await app.bulk.undo().click();
    // Undo removes itself: the focus goes to the bar, not to the page.
    await expect(app.bulk.close()).toBeFocused();
    await expect(app.bulk.done()).toHaveText('Undone 2 items');
    await expect(app.bulk.box('Um A')).toBeVisible();
    await expect(app.bulk.box('Um B')).toBeVisible();
    await expect.poll(metaOf(lif, a)).toContain('status: todo');
    expect(metaOf(lif, b)()).toContain('status: todo');
    await expect(app.bulk.undo()).toHaveCount(0);
    // Close takes the bar away, and the button went with it: the focus goes to the list.
    await app.bulk.close().click();
    await expect(app.bulk.bar()).toHaveCount(0);
    await expect(page.locator(`${GRID} :focus, ${GRID}:focus`)).toHaveCount(1);
  });

  test('the bar stays when the push of the list removes the rows before the answer of the write arrives', async ({ page, lif, app }) => {
    await lif.create('Ud A', { status: 'todo' });
    await lif.create('Ud B', { status: 'todo' });
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      async (route) => {
        if (route.request().method() !== 'POST' || !/UpdateItems/.test(route.request().postData() ?? '')) return route.fallback();
        const response = await route.fetch(); // the server writes now, the list is pushed, the page hears the answer 2 s later
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await route.fulfill({ response });
      }
    );
    await app.goto('/items?f.status=todo');
    for (const title of ['Ud A', 'Ud B']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.box('Ud A')).toHaveCount(0);
    await expect(app.bulk.bar()).toBeVisible();
    await expect(app.bulk.done()).toHaveText('Changed 2 items', { timeout: 10_000 });
    await expect(app.bulk.undo()).toBeVisible();
  });

  test('a parent the change created is kept, and the bar says so', async ({ page, lif, app }) => {
    const a = await lif.create('Uk A', { type: 'task' });
    await lif.create('Uk existing epic', { type: 'epic' });
    await app.goto('/items');
    await app.bulk.box('Uk A').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Uk fresh epic');
    await page.getByRole('option', { name: /Create .Uk fresh epic. as epic/ }).click();
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(metaOf(lif, a)).toContain('parent:');
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 1 item');
    await expect(app.bulk.created()).toContainText('was kept');
    await expect.poll(metaOf(lif, a)).not.toContain('parent:');
    expect(lif.run(['list', '--search', 'Uk fresh epic', '--json'])).toContain('Uk fresh epic');
  });

  test('an Undo that stops midway says how many were undone', async ({ page, lif, app }) => {
    const ids = [await lif.create('Us A', { status: 'todo' }), await lif.create('Us B', { status: 'todo' })];
    await app.goto('/items');
    for (const title of ['Us A', 'Us B']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await answerBatchOnce(page, { code: 'FILE_ERROR', failures: [{ id: ids[1], code: 'FILE_ERROR', message: 'disk full' }], written: [{ id: ids[0], etag: 'n1' }], skipped: [] }, 'write failed');
    await app.bulk.undo().click();
    await expect(app.bulk.problem()).toContainText('Undone 1 item, then stopped. 1 item not undone.');
    await expect(app.bulk.failures()).toContainText(`${ids[1]} Us B: disk full`);
  });

  test('Undo survives a switch to the Roadmap and back', async ({ page, lif, app }) => {
    const a = await lif.create('Ur A', { status: 'todo' });
    await app.goto('/items?view=roadmap');
    await app.items.switchView('List');
    await app.bulk.box('Ur A').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.undo()).toBeVisible();
    // The bar takes the toolbar's row, so the view switch is reached through the history.
    await page.goBack();
    await expect(app.roadmap.grid()).toBeVisible();
    await expect(app.bulk.bar()).toHaveCount(0);
    await expect(app.items.viewSwitch()).toBeVisible();
    await page.goForward();
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 1 item');
    await expect.poll(metaOf(lif, a)).toContain('status: todo');
  });
});
