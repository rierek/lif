import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './app';
import { answerBatchOnce } from './bulk';
import { holdFeed } from './pages';

// Status, Type and Priority of the checked rows in one step (desk only).

const metaOf = (lif: { run: (args: string[]) => string }, id: string) => () => lif.run(['show', id, '--meta']);

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

test.describe('bulk field actions', () => {
  test('Status lists every status but the archive ones with a count per value; a pick writes the lacking rows and keeps them checked', async ({ lif, app }) => {
    const a = await lif.create('Fld A', { status: 'todo' });
    const b = await lif.create('Fld B', { status: 'todo' });
    const c = await lif.create('Fld C', { status: 'in-progress' });
    await app.goto('/items');
    for (const title of ['Fld A', 'Fld B', 'Fld C']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await expect(app.bulk.menu('Status').getByRole('menuitem')).toHaveText([
      'in-progresschanges 2 · already 1',
      'todochanges 1 · already 2',
      'draftchanges 3'
    ]);
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect.poll(metaOf(lif, a)).toContain('status: in-progress');
    await expect.poll(metaOf(lif, b)).toContain('status: in-progress');
    await expect(app.bulk.count()).toHaveText('3 selected');
    expect(metaOf(lif, c)()).toContain('status: in-progress');
  });

  test('Type and Priority set their field; a value every row has cannot be picked', async ({ lif, app }) => {
    const a = await lif.create('Fld T1', { status: 'todo', type: 'task' });
    const b = await lif.create('Fld T2', { status: 'todo', type: 'task' });
    await app.goto('/items');
    await app.bulk.box('Fld T1').check();
    await app.bulk.box('Fld T2').check();
    await app.bulk.action('Type').click();
    await expect(app.bulk.choice('task')).toHaveAttribute('aria-disabled', 'true');
    const colour = (value: string) => app.bulk.choice(value).getByText(value, { exact: true }).evaluate((el) => getComputedStyle(el).color);
    expect(await colour('task'), 'a value that cannot be picked looks off').not.toBe(await colour('bug'));
    await app.bulk.choice('bug').click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect.poll(metaOf(lif, a)).toContain('type: bug');
    await expect.poll(metaOf(lif, b)).toContain('type: bug');
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect.poll(metaOf(lif, a)).toContain('priority: high');
    await expect.poll(metaOf(lif, b)).toContain('priority: high');
  });

  test('a refused call says nothing was changed and lists the items; Apply again repeats the action on the current rows', async ({ page, lif, app }) => {
    const a = await lif.create('Fld R1', { status: 'todo' });
    const b = await lif.create('Fld R2', { status: 'todo' });
    await answerBatchOnce(page, { code: 'CONFLICT', failures: [{ id: b, code: 'CONFLICT', message: 'etag mismatch: provided x, current is y' }] });
    await app.goto('/items');
    await app.bulk.box('Fld R1').check();
    await app.bulk.box('Fld R2').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    await expect(app.bulk.failures()).toHaveCount(1);
    await expect(app.bulk.failures()).toContainText(b);
    await expect(app.bulk.failures()).toContainText('Fld R2');
    // A conflict reads as on the conflict banner of the drawer, with no etag of the server.
    await expect(app.bulk.failures()).toContainText('This item changed on disk since you opened it.');
    await expect(app.bulk.problem()).not.toContainText('etag');
    expect(metaOf(lif, a)()).toContain('status: todo');
    await app.bulk.again().click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect(app.bulk.problem()).toBeHidden();
    await expect.poll(metaOf(lif, a)).toContain('status: in-progress');
    await expect.poll(metaOf(lif, b)).toContain('status: in-progress');
  });

  test('before the list has our write, the next change and its Undo build on it; a foreign change is still refused', async ({ page, lif, app }) => {
    const a = await lif.create('Fld Q1', { status: 'todo', type: 'task' });
    const b = await lif.create('Fld Q2', { status: 'todo', type: 'task' });
    const feed = await holdFeed(page);
    await app.goto('/items');
    await app.bulk.box('Fld Q1').check();
    await app.bulk.box('Fld Q2').check();
    feed.hold();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect.poll(metaOf(lif, b)).toContain('status: in-progress');
    await app.bulk.action('Type').click();
    await app.bulk.choice('bug').click();
    await expect.poll(metaOf(lif, b)).toContain('type: bug');
    await app.bulk.undo().click();
    await expect.poll(metaOf(lif, b)).toContain('type: task');
    expect(metaOf(lif, a)()).toContain('status: in-progress');

    lif.run(['update', a, '--title', 'Fld Q1 from the shell']);
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.failures()).toHaveCount(1);
    await expect(app.bulk.failures()).toContainText(a);
    expect(metaOf(lif, b)()).not.toContain('priority: high');
  });

  // Both orders: the push of our write after its answer, and before it.
  for (const first of ['answer', 'list'] as const) {
    test(`files put back byte for byte after a bulk change are written again (${first} first)`, async ({ page, lif, app }) => {
      const titles = ['Fld B1', 'Fld B2'];
      const ids = [await lif.create(titles[0]!, { status: 'todo' }), await lif.create(titles[1]!, { status: 'todo' })];
      const files = ids.map((id) => join(lif.lifPath, readdirSync(lif.lifPath).find((name) => name.startsWith(`${id}--`))!));
      const before = files.map((file) => readFileSync(file));
      const shows = async (status: string) => {
        for (const title of titles) await expect(app.items.row(title)).toContainText(status);
      };
      const feed = await holdFeed(page);
      let answer = () => {};
      const answered = new Promise<void>((resolve) => (answer = resolve));
      await page.route(
        (url) => url.pathname.endsWith('/api/graphql'),
        async (route) => {
          if (!/UpdateItems/.test(route.request().postData() ?? '')) return route.fallback();
          const response = await route.fetch();
          await answered;
          await route.fulfill({ response });
        }
      );
      await app.goto('/items');
      for (const title of titles) await app.bulk.box(title).check();
      if (first === 'answer') feed.hold();
      const pick = async () => {
        await app.bulk.action('Status').click();
        await app.bulk.choice('in-progress').click();
      };
      await pick();
      if (first === 'list') await shows('in-progress');
      answer();
      await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
      feed.release();
      await shows('in-progress');
      files.forEach((file, at) => writeFileSync(file, before[at]!));
      await shows('todo');
      await pick();
      for (const id of ids) await expect.poll(metaOf(lif, id)).toContain('status: in-progress');
      // The files change before the server answers: the test ends only after `route.fetch` has that answer, else the teardown of `app` closes the proxy under it.
      await page.unrouteAll({ behavior: 'wait' });
    });
  }

  test('the menus and Clear wait until the write is answered', async ({ page, lif, app }) => {
    await lif.create('Fld W1', { status: 'todo' });
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      async (route) => {
        if (/UpdateItems/.test(route.request().postData() ?? '')) await answered;
        await route.fallback();
      }
    );
    await app.goto('/items');
    await app.bulk.box('Fld W1').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    for (const name of ['Status', 'Type', 'Priority', 'Tags', 'Parent', 'Blocked by', 'Blocking']) await expect(app.bulk.action(name)).toHaveAttribute('aria-disabled', 'true');
    await expect(app.bulk.clear()).toHaveAttribute('aria-disabled', 'true');
    await app.bulk.clear().click({ force: true });
    await expect(app.bulk.count()).toHaveText('1 selected');
    answer();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    await expect(app.bulk.action('Status')).not.toHaveAttribute('aria-disabled');
    await expect(app.bulk.clear()).not.toHaveAttribute('aria-disabled');
  });

  test('a row menu acts on its own row while others are checked', async ({ lif, app }) => {
    const a = await lif.create('Fld M1', { status: 'todo' });
    const b = await lif.create('Fld M2', { status: 'todo' });
    const c = await lif.create('Fld M3', { status: 'todo' });
    await app.goto('/items');
    await app.bulk.box('Fld M1').check();
    await app.bulk.box('Fld M2').check();
    await app.items.rowMenu('Fld M3').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    await expect(app.items.notice()).toContainText('Moved “Fld M3” to the trash.');
    await expect(app.items.row('Fld M3')).toHaveCount(0);
    await expect(app.bulk.count()).toHaveText('2 selected');
    expect(metaOf(lif, a)()).toContain('status: todo');
    expect(metaOf(lif, b)()).toContain('status: todo');
    expect(() => lif.run(['show', c])).toThrow();
  });

  test('the report ends with another view: its rows are not checked any more', async ({ page, lif, app }) => {
    const id = await lif.create('Fld S1', { status: 'todo' });
    await answerBatchOnce(page, { code: 'CONFLICT', failures: [{ id, code: 'CONFLICT', message: 'etag mismatch: provided x, current is y' }] });
    await app.goto('/items');
    await app.bulk.box('Fld S1').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.problem()).toContainText('Nothing was changed.');
    // With no row checked there is nothing to apply again to.
    await app.bulk.box('Fld S1').uncheck();
    await expect(app.bulk.problem()).toBeVisible();
    await expect(app.bulk.again()).toBeHidden();
    await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: /^Ready(,|$)/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ready');
    await expect(app.bulk.problem()).toBeHidden();
    await expect(app.bulk.again()).toBeHidden();
  });

  test('a refusal that is not a conflict offers no Apply again', async ({ page, lif, app }) => {
    const a = await lif.create('Fld V1', { status: 'todo' });
    await lif.create('Fld V2', { status: 'todo' });
    await answerBatchOnce(page, { code: 'VALIDATION_ERROR', failures: [{ id: a, code: 'VALIDATION_ERROR', message: 'status not allowed' }] }, 'refused');
    await app.goto('/items');
    await app.bulk.box('Fld V1').check();
    await app.bulk.box('Fld V2').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.failures()).toContainText('status not allowed');
    await expect(app.bulk.again()).toBeHidden();
  });

  test('a write that stops midway says how many were changed, where it stopped and how many were not', async ({ page, lif, app }) => {
    const ids = [await lif.create('Fld P1', { status: 'todo' }), await lif.create('Fld P2', { status: 'todo' }), await lif.create('Fld P3', { status: 'todo' })];
    await answerBatchOnce(
      page,
      {
        code: 'FILE_ERROR',
        failures: [{ id: ids[1], code: 'FILE_ERROR', message: 'disk full' }],
        written: [{ id: ids[0], etag: 'n1' }],
        skipped: [ids[2]]
      },
      'write failed'
    );
    await app.goto('/items');
    for (const title of ['Fld P1', 'Fld P2', 'Fld P3']) await app.bulk.box(title).check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.problem()).toContainText('Changed 1 item, then stopped. 2 items not changed.');
    await expect(app.bulk.failures()).toContainText(`${ids[1]} Fld P2: disk full`);
    await expect(app.bulk.again()).toBeHidden();
  });

  test('the actions are off with the reason while the server refuses changes', async ({ page, lif, app }) => {
    await lif.create('Fld O1', { status: 'todo' });
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      (route) =>
        route.request().method() === 'POST' && /UpdateItems/.test(route.request().postData() ?? '')
          ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) })
          : route.fallback()
    );
    await app.goto('/items');
    await app.bulk.box('Fld O1').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.action('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.bulk.action('Status')).toHaveAttribute('title', /refuses changes/);
    await expect(app.bulk.bar().getByTestId('bulk-blocked')).toContainText('refuses changes');
    await expect(app.bulk.clear()).toBeEnabled();
  });
});

test.describe('a new parent from the bar', () => {
  test('moves what was checked at the pick, also when the checks change while it is made', async ({ page, lif, app }) => {
    const a = await lif.create('Np A', { status: 'todo' });
    const b = await lif.create('Np B', { status: 'todo' });
    await lif.create('Np epic', { type: 'epic', status: 'draft' });
    await app.goto('/items');
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      async (route) => {
        if (/CreateItem/.test(route.request().postData() ?? '')) await answered;
        await route.fallback();
      }
    );
    await app.bulk.box('Np A').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Fresh one');
    await app.bulk.option(/Create “Fresh one”/).click();
    await app.bulk.box('Np A').uncheck();
    await app.bulk.box('Np B').check();
    answer();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    expect(metaOf(lif, a)()).toContain('parent:');
    expect(metaOf(lif, b)()).not.toContain('parent:');
  });

  test('a lost answer says the parent may exist, keeps the checks and sends nothing again', async ({ page, lif, app }) => {
    const a = await lif.create('Np M', { status: 'todo' });
    await lif.create('Np epic', { type: 'epic', status: 'draft' });
    await app.goto('/items');
    let sent = 0;
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      async (route) => {
        if (!/CreateItem/.test(route.request().postData() ?? '')) return route.fallback();
        sent += 1;
        // The server makes the item, the answer never arrives.
        await route.fetch();
        await route.abort();
      }
    );
    await app.bulk.box('Np M').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Lost parent');
    await app.bulk.option(/Create “Lost parent”/).click();
    await expect(app.bulk.problem()).toContainText('No answer from the server. “Lost parent” may exist already.');
    await expect(app.bulk.problem()).not.toContainText('Network');
    await expect(app.bulk.count()).toHaveText('1 selected');
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Lost parent');
    await expect(app.bulk.option(/Lost parent/)).toHaveCount(1);
    await expect(app.bulk.option(/Create/)).toHaveCount(0);
    expect(sent).toBe(1);
    expect(metaOf(lif, a)()).not.toContain('parent:');
  });

  test('a double click on "Create" does not reach the row under the list', async ({ lif, app }) => {
    const titles = ['Np C', 'Np D', 'Np E', 'Np F', 'Np G', 'Np H', 'Np I', 'Np J', 'Np K', 'Np L'];
    const ids: string[] = [];
    for (const title of titles) ids.push(await lif.create(title, { status: 'todo' }));
    await lif.create('Np epic', { type: 'epic', status: 'draft' });
    await app.goto('/items');
    await app.bulk.box('Np C').check();
    await app.bulk.action('Parent').click();
    await app.bulk.parentField().fill('Fresh two');
    await app.bulk.option(/Create “Fresh two”/).dblclick();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    await expect(app.bulk.count()).toHaveText('1 selected');
    expect(ids.filter((id) => metaOf(lif, id)().includes('parent:'))).toEqual([ids[0]]);
  });
});
