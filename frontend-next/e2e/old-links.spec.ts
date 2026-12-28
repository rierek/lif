import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './app';
import { PREFIX } from './proxy';

// Bookmarks of the web UI up to 0.23, behind a proxy that mounts lif-serve under /lif (beans-sa7a).

test('/planning opens the item list and /planning/board the Board', async ({ page, lif, app }) => {
  await lif.create('Old Plan', { status: 'todo', type: 'task' });

  await app.goto('/planning');
  await expect(page).toHaveURL(app.url('/items'));
  await expect(app.items.row(/Old Plan/)).toBeVisible();

  await app.goto('/planning/board');
  await expect(page).toHaveURL(app.url('/items?view=board'));
  await expect(page.getByRole('button', { name: /^Old Plan, / })).toBeVisible();
});

test('an old link with ?item=<id> opens that item, on every old address and at /', async ({ page, lif, app }) => {
  const id = await lif.create('Old Item', { status: 'todo', type: 'task' });
  const links = [
    ['/', '/start?'],
    ['/planning', '/items?'],
    ['/planning/board', '/items?view=board&'],
    [`/workspace/${id}`, '/start?']
  ];
  for (const [from, to] of links) {
    // A parameter of no page of today is dropped.
    await app.goto(`${from}?chat=1&item=${id}`);
    await expect(page).toHaveURL(app.url(`${to}item=${id}`));
    await expect(app.items.drawerTitle('Old Item')).toBeVisible();
  }
});

test('/?item=<id> opens that item over the home view', async ({ page, lif, app }) => {
  const id = await lif.create('Home Item', { status: 'todo', type: 'task' });
  writeFileSync(join(lif.lifPath, 'views.yml'), 'home: todo\nviews:\n  - id: todo\n    name: Todo\n    query: f.status=todo\n');

  await app.goto(`/?item=${id}`);
  await expect(page).toHaveURL(app.url(`/items?f.status=todo&saved=todo&item=${id}`));
  await expect(app.items.drawerTitle('Home Item')).toBeVisible();
});

test('/workspace/<id> shows Start', async ({ page, lif, app }) => {
  const id = await lif.create('Old Workspace', { status: 'in-progress', type: 'task' });

  await app.goto(`/workspace/${id}`);
  await expect(page).toHaveURL(app.url('/start'));
  await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();
  await expect(app.items.drawer()).toBeHidden();
});

test('the old links stay under the path prefix of the proxy, also on a reload', async ({ page, lif, app }) => {
  const id = await lif.create('Prefixed', { status: 'todo', type: 'task' });
  const bad: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400 || !new URL(res.url()).pathname.startsWith(`${PREFIX}/`)) bad.push(`${res.status()} ${res.url()}`);
  });

  // The nested addresses are the ones whose assets could resolve beside the prefix.
  for (const from of ['/planning/board', `/workspace/${id}`]) {
    await app.goto(`${from}?item=${id}`);
    await expect(app.items.drawerTitle('Prefixed')).toBeVisible();
    await page.reload();
    await expect(app.items.drawerTitle('Prefixed')).toBeVisible();
  }
  expect(bad).toEqual([]);
});

test('Back after an old link leaves it, without a loop', async ({ page, lif, app }) => {
  await lif.create('Back Row', { status: 'todo', type: 'task' });
  await app.goto('/problems');
  await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();

  for (const [from, to] of [
    ['/planning', '/items'],
    ['/planning/board', '/items?view=board'],
    ['/workspace/nope-1', '/start']
  ]) {
    await app.goto(from);
    await expect(page).toHaveURL(app.url(to));
    await page.goBack();
    await expect(page).toHaveURL(app.url('/problems'));
    await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();
  }
});

test('an old link to an unknown item says that it does not exist', async ({ page, app }) => {
  await app.goto('/planning?item=nope-1');
  await expect(page).toHaveURL(app.url('/items?item=nope-1'));
  await expect(app.items.drawer().getByText('This item does not exist.')).toBeVisible();
  await app.items.closeButton().click();
  await expect(app.items.drawer()).toBeHidden();
  await expect(page).toHaveURL(app.url('/items'));
});
