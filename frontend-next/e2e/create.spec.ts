import type { Page, Request } from '@playwright/test';
import { test, expect } from './app';
import type { App } from './pages';

// The form of a new item (beans-9dgn): the fields of the edit form in the drawer under `?new=1`, one `createItem` for everything, the
// leave question, and what happens after a refusal or a missing answer.

const form = (app: App) => app.items.drawer().getByRole('form', { name: /^New (item|child)$/ });
const title = (app: App) => form(app).getByRole('textbox', { name: 'Title' });
const create = (app: App) => form(app).getByRole('button', { name: /^Create( again)?$/ });
const cancel = (app: App) => form(app).getByRole('button', { name: 'Cancel' });
const editor = (app: App) => form(app).getByRole('textbox', { name: 'Description' });
const message = (app: App) => form(app).getByRole('alert');

type Stored = { id: string; title: string; type: string; status: string; priority: string; tags: string[]; parentId: string | null; blockedByIds: string[]; blockingIds: string[]; body: string; extra: Record<string, unknown> | null };
const FIELDS = 'id title type status priority tags parentId blockedByIds blockingIds body extra';
const itemsTitled = async (lif: { graphql: <T>(query: string) => Promise<T> }, wanted: string) =>
  (await lif.graphql<{ items: Stored[] }>(`{ items { ${FIELDS} } }`)).items.filter((item) => item.title === wanted);

const isCreate = (request: Request) => request.method() === 'POST' && (request.postData() ?? '').includes('mutation CreateItem');
/** Counts the creates the page sends. */
function creates(page: Page) {
  const sent: string[] = [];
  page.on('request', (request) => isCreate(request) && sent.push(request.postData()!));
  return sent;
}

async function open(app: App, path = '/items?new=1') {
  await app.goto(path);
  await expect(title(app)).toBeFocused();
}

test.describe('the form of a new item', () => {
  test('?new=1 shows it at the whole width with the defaults of the project; parent= preselects the parent and a type it can hold', async ({ lif, app, viewport }) => {
    const milestone = await lif.create('Release 1', { type: 'milestone' });
    await open(app);
    await expect(form(app)).toHaveAccessibleName('New item');
    for (const [field, value] of [['Type', 'task'], ['Status', 'todo'], ['Priority', 'normal']]) await expect(app.edit.menuButton(field!)).toHaveAccessibleName(`${field}: ${value}`);
    await expect(form(app).getByTestId('parent-field')).toContainText('No parent');
    await expect(create(app)).toBeDisabled();
    await expect(form(app).getByRole('status')).toContainText('Enter a title to create the item.');
    const box = (await app.items.drawer().boundingBox())!;
    expect(box.width).toBeGreaterThan(viewport!.width * 0.7);

    await open(app, `/items?new=1&parent=${milestone}`);
    await expect(form(app).getByTestId('parent-field')).toContainText('Release 1');
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: task');
  });

  test('everything typed goes into one createItem; the new item opens and Back shows no filled form', async ({ page, lif, app }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    const blocker = await lif.create('Choose the protocol');
    const waiting = await lif.create('Ship the client');
    await lif.create('Tagged', { tags: ['server'], extra: { owner: 'erik' } });
    const sent = creates(page);
    await app.goto('/items');
    await expect(app.items.row(/Sync engine/)).toBeVisible();
    await page.evaluate((id) => history.pushState({}, '', `${location.pathname}?new=1&parent=${id}`), epic);
    await title(app).fill('Retry a lost connection');
    await app.edit.pick('Type', 'bug');
    await app.edit.pick('Status', 'in-progress');
    await app.edit.pick('Priority', 'high');
    await form(app).getByRole('button', { name: 'Add tag' }).click();
    await app.edit.tagField().fill('server');
    await app.edit.option('server').click();
    for (const [label, pick] of [['Blocked by', 'Choose the protocol'], ['Blocking', 'Ship the client']]) {
      await form(app).getByRole('button', { name: `Add to ${label}` }).click();
      await page.getByRole('combobox', { name: `Add to ${label}` }).fill(pick!);
      await page.getByRole('option', { name: new RegExp(pick!) }).click();
    }
    await form(app).getByRole('button', { name: 'Add key' }).click();
    await page.getByRole('combobox', { name: 'Add a key' }).fill('owner');
    await page.getByRole('option', { name: /^owner/ }).click();
    await form(app).getByRole('textbox', { name: 'owner', exact: true }).fill('erik');
    await editor(app).click();
    await page.keyboard.type('The socket stays closed after sleep.');
    await create(app).click();

    await expect(page).toHaveURL(/[?&]item=[^&]+$/);
    await expect(app.items.drawerTitle('Retry a lost connection')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Created' })).toHaveCount(0);
    expect(sent).toHaveLength(1);
    const [made] = await itemsTitled(lif, 'Retry a lost connection');
    expect(made).toMatchObject({ type: 'bug', status: 'in-progress', priority: 'high', tags: ['server'], parentId: epic, blockedByIds: [blocker], blockingIds: [waiting], extra: { owner: 'erik' } });
    expect(made!.body.trim()).toBe('The socket stays closed after sleep.');
    expect(page.url()).toContain(`item=${made!.id}`);
    await page.goBack();
    await expect(page).not.toHaveURL(/new=1/);
    await expect(form(app)).toHaveCount(0);
  });

  test('Enter twice and a double click create one item; Mod+S creates too', async ({ page, lif, app }) => {
    const sent = creates(page);
    await open(app);
    await title(app).fill('Only once');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(app.items.drawerTitle('Only once')).toBeVisible();
    expect(await itemsTitled(lif, 'Only once')).toHaveLength(1);

    await open(app);
    await title(app).fill('Clicked twice');
    await create(app).dblclick();
    await expect(app.items.drawerTitle('Clicked twice')).toBeVisible();
    expect(await itemsTitled(lif, 'Clicked twice')).toHaveLength(1);

    await open(app);
    await title(app).fill('By the save key');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(app.items.drawerTitle('By the save key')).toBeVisible();
    expect(sent).toHaveLength(3);
  });

  test('a refused prefix keeps every value and says why, above the fields and beside the prefix', async ({ page, lif, app }) => {
    await open(app);
    await title(app).fill('Wrong prefix');
    await app.edit.pick('Priority', 'low');
    await form(app).getByRole('button', { name: 'More' }).click();
    await form(app).getByRole('textbox', { name: 'ID prefix' }).fill('nope-');
    await create(app).click();
    await expect(message(app)).toContainText('prefix "nope-" is not configured');
    await expect(form(app).getByRole('textbox', { name: 'ID prefix' })).toHaveAccessibleDescription(/not configured/);
    await expect(title(app)).toHaveValue('Wrong prefix');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: low');
    await expect(form(app).getByRole('status')).toContainText('Not created.');
    await expect(page).toHaveURL(/new=1/);
    expect(await itemsTitled(lif, 'Wrong prefix')).toHaveLength(0);
    await form(app).getByRole('textbox', { name: 'ID prefix' }).fill('');
    await create(app).click();
    await expect(app.items.drawerTitle('Wrong prefix')).toBeVisible();
  });

  test('without an answer the values stay and nothing is sent again by itself; only "Create again" sends', async ({ page, lif, app }) => {
    let lose = true;
    // The server writes the item; its answer never reaches the page.
    await page.route(/\/api\/graphql/, async (route) => {
      if (!lose || !isCreate(route.request())) return route.fallback();
      await route.fetch();
      await route.abort();
    });
    const sent = creates(page);
    await open(app);
    await title(app).fill('Lost answer');
    await page.keyboard.press('Enter');
    await expect(message(app)).toContainText('No answer from the server. The item may have been created');
    await expect(title(app)).toHaveValue('Lost answer');
    await expect.poll(async () => (await itemsTitled(lif, 'Lost answer')).length).toBe(1);
    await title(app).press('Enter');
    await title(app).press('ControlOrMeta+s');
    await expect(form(app).getByRole('button', { name: 'Create again' })).toBeEnabled();
    expect(sent).toHaveLength(1);
    lose = false;
    await form(app).getByRole('button', { name: 'Create again' }).click();
    await expect(app.items.drawerTitle('Lost answer')).toBeVisible();
    expect(sent).toHaveLength(2);
  });

  test('closes at once while nothing is typed; else Escape, Cancel and Back ask', async ({ page, app }) => {
    await open(app);
    await page.keyboard.press('Escape');
    await expect(form(app)).toHaveCount(0);
    await expect(page).not.toHaveURL(/new=1/);

    await open(app);
    await title(app).fill('Half typed');
    await page.keyboard.press('Escape');
    await expect(app.edit.discardDialog()).toBeVisible();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(title(app)).toHaveValue('Half typed');
    await cancel(app).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(form(app)).toHaveCount(0);
    await expect(page).not.toHaveURL(/new=1/);

    // A step inside the app: a load of the page would ask the browser's own question instead.
    await app.goto('/items');
    await expect(app.items.viewSwitch()).toBeVisible();
    await page.evaluate(() => history.pushState({}, '', `${location.pathname}?new=1`));
    await title(app).fill('Still typed');
    await page.goBack();
    await expect(app.edit.discardDialog()).toBeVisible();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(form(app)).toHaveCount(0);
  });

  test('a new item the filters hide is told in the message region', async ({ page, lif, app }) => {
    await lif.create('A bug', { type: 'bug' });
    await open(app, '/items?f.type=bug&new=1');
    await title(app).fill('A hidden task');
    await create(app).click();
    await expect(app.items.drawerTitle('A hidden task')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Created “A hidden task”' })).toBeVisible();
  });

  test('a parent that cannot hold the chosen type stays and says so', async ({ lif, app }) => {
    const feature = await lif.create('Search box', { type: 'feature' });
    await open(app, `/items?new=1&parent=${feature}`);
    await expect(form(app).getByTestId('parent-field')).not.toContainText('cannot hold');
    await app.edit.pick('Type', 'epic');
    await expect(form(app).getByTestId('parent-field')).toContainText('Search box cannot hold an epic');
    await expect(form(app).getByTestId('parent-field')).toContainText(feature);
  });

  test('while the server is gone, Create is off with the reason', async ({ lif, app }) => {
    await open(app);
    await title(app).fill('Offline');
    await lif.stopServer();
    await expect(create(app)).toBeDisabled();
    await expect(form(app).getByRole('status')).toContainText('The list may be out of date. Changes are paused.');
    await lif.startServer();
    await expect(create(app)).toBeEnabled({ timeout: 20_000 });
    await expect(title(app)).toHaveValue('Offline');
  });
});

test.describe('a project with its own types, statuses and prefix', () => {
  test.use({
    lifConfigExtra:
      'types:\n  - name: saga\n    rank: 1\n  - name: chore\n    rank: 2\nstatuses:\n  - name: idea\n    color: green\n  - name: shipped\n    color: blue\n    archive: true\nlif:\n  path: .lif\n  prefix: acme-\n  id_length: 4\n  default_status: idea\n  default_type: chore\n'
  });

  test('the form starts with them and creates with them', async ({ page, lif, app }) => {
    await open(app);
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: chore');
    await expect(app.edit.menuButton('Status')).toHaveAccessibleName('Status: idea');
    await title(app).fill('Own workflow');
    await page.keyboard.press('Enter');
    await expect(app.items.drawerTitle('Own workflow')).toBeVisible();
    const [made] = await itemsTitled(lif, 'Own workflow');
    expect(made).toMatchObject({ type: 'chore', status: 'idea' });
    expect(made!.id).toMatch(/^acme-/);
  });
});
