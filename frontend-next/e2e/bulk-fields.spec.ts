import { test, expect } from './app';
import { answerBatchOnce } from './bulk';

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
      'draftchanges 3 · already 0'
    ]);
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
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
    await app.bulk.choice('bug').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect.poll(metaOf(lif, a)).toContain('type: bug');
    await expect.poll(metaOf(lif, b)).toContain('type: bug');
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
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
    await expect(app.bulk.failures()).toContainText('etag mismatch');
    expect(metaOf(lif, a)()).toContain('status: todo');
    await app.bulk.again().click();
    await expect(app.bulk.done()).toHaveText('Changed 2 items');
    await expect(app.bulk.problem()).toBeHidden();
    await expect.poll(metaOf(lif, a)).toContain('status: in-progress');
    await expect.poll(metaOf(lif, b)).toContain('status: in-progress');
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
