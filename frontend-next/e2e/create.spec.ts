import type { Page, Request } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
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

/** Holds every `createItem` until `release` is called. */
async function holdCreate(page: Page, refuse = false) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/graphql/, async (route) => {
    if (!isCreate(route.request())) return route.fallback();
    await gate;
    if (refuse) return route.fulfill({ json: { errors: [{ message: 'the disk is full' }], data: null } });
    return route.fallback();
  });
  return release;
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
    await expect(message(app)).toContainText(/Not an allowed prefix\. Allowed: \S+-/);
    await expect(form(app).getByRole('textbox', { name: 'ID prefix' })).toHaveAccessibleDescription(/Not an allowed prefix/);
    await expect(form(app).getByRole('textbox', { name: 'ID prefix' })).toHaveAttribute('aria-invalid', 'true');
    await expect(title(app)).toHaveValue('Wrong prefix');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: low');
    await expect(form(app).getByRole('status')).toContainText('Not created.');
    await expect(page).toHaveURL(/new=1/);
    expect(await itemsTitled(lif, 'Wrong prefix')).toHaveLength(0);
    await form(app).getByRole('textbox', { name: 'ID prefix' }).fill('');
    await create(app).click();
    await expect(app.items.drawerTitle('Wrong prefix')).toBeVisible();
  });

  test('a refused link says so under its field; taking it out takes the message along', async ({ page, lif, app }) => {
    const other = await lif.create('Both ways');
    await open(app);
    await title(app).fill('Circle');
    for (const label of ['Blocked by', 'Blocking']) {
      await form(app).getByRole('button', { name: `Add to ${label}` }).click();
      await page.getByRole('combobox', { name: `Add to ${label}` }).fill('Both ways');
      await page.getByRole('option', { name: /Both ways/ }).click();
    }
    await create(app).click();
    await expect(message(app).first()).toContainText(other);
    await form(app).getByRole('button', { name: 'Remove link to Both ways' }).last().click();
    await expect(message(app)).toHaveCount(0);
    await create(app).click();
    await expect(app.items.drawerTitle('Circle')).toBeVisible();
    expect(await itemsTitled(lif, 'Circle')).toHaveLength(1);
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

  test('a refusal of the parent goes with another type', async ({ lif, app }) => {
    const feature = await lif.create('Search box', { type: 'feature' });
    await open(app, `/items?new=1&parent=${feature}`);
    await title(app).fill('Too big');
    await app.edit.pick('Type', 'epic');
    await create(app).click();
    await expect(parentOf(app)).toContainText('epic items can only have');
    await app.edit.pick('Type', 'task');
    await expect(form(app)).not.toContainText('epic items can only have');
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

const newItem = (app: App, page: Page) => page.getByRole('button', { name: 'New item', exact: true });
const parentOf = (app: App) => form(app).getByTestId('parent-field');

test.describe('ways to start a new item', () => {
  test('"New item" stands at the right end of the title line and opens the form; Cancel goes back and returns the focus', async ({ page, lif, app, viewport }) => {
    await lif.create('One row');
    await app.goto('/items');
    await expect(app.items.row(/One row/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    const button = newItem(app, page);
    await expect(button).toHaveAttribute('aria-keyshortcuts', 'n');
    const box = (await button.boundingBox())!;
    const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
    const help = (await page.getByRole('button', { name: 'Help (?)' }).boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(viewport!.width - 48);
    expect(Math.abs(box.y - heading.y)).toBeLessThan(12);
    expect(box.y + box.height).toBeLessThanOrEqual(help.y);
    if (viewport!.width < SIZES.tablet.width) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await button.click();
    await expect(title(app)).toBeFocused();
    await expect(form(app)).toHaveAccessibleName('New item');
    await page.keyboard.press('Escape');
    await expect(form(app)).toHaveCount(0);
    await expect(button).toBeFocused();
    // The drawer keeps no width of the form: an item opens beside the list.
    await app.items.select(/One row/);
    await expect(app.items.drawerTitle('One row')).toBeVisible();
    if (viewport!.width >= SIZES.tablet.width) await expect(app.items.row(/One row/)).toBeVisible();
  });

  test('stays reachable beside "Changed" of a saved view and while the bulk bar replaces the toolbar, also with the drawer docked at 1110', async ({ page, lif, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'a phone has no rows to check');
    const id = await lif.create('A rather long title of the checked item', { type: 'bug' });
    await app.goto('/items');
    await app.bulk.box('A rather long title of the checked item').click();
    await expect(app.bulk.bar()).toBeVisible();
    await expect(newItem(app, page)).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1110, height: 800 });
    await app.goto(`/items?f.type=bug&item=${id}`);
    await expect(page.getByRole('button', { name: 'Save view' })).toBeVisible();
    await expect(newItem(app, page)).toBeInViewport({ ratio: 1 });
    const button = (await newItem(app, page).boundingBox())!;
    const save = (await page.getByRole('button', { name: 'Save view' }).boundingBox())!;
    expect(save.x + save.width <= button.x || save.y >= button.y + button.height).toBe(true);
  });

  test('n opens the form and c opens it with the open item as parent; neither acts in a text field', async ({ page, lif, app }) => {
    const id = await lif.create('Search box', { type: 'feature' });
    await app.goto('/items');
    await expect(app.items.row(/Search box/)).toBeVisible();
    await page.keyboard.press('n');
    await expect(form(app)).toHaveAccessibleName('New item');
    await expect(parentOf(app)).toContainText('No parent');
    await title(app).pressSequentially('nc');
    await expect(title(app)).toHaveValue('nc');

    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Search box')).toBeVisible();
    await expect(app.items.drawerMenu()).toBeVisible();
    await page.keyboard.press('c');
    await expect(form(app)).toHaveAccessibleName('New child');
    await expect(parentOf(app)).toContainText('Search box');
    await page.keyboard.press('Escape');
    await expect(app.items.drawerTitle('Search box')).toBeVisible();
  });

  test('"New child" stands in the drawer menu and the row menu; a type that can hold nothing has none, and c says why', async ({ page, lif, app, viewport }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    const task = await lif.create('Write the parser');
    await app.goto(`/items?item=${epic}`);
    await app.items.drawerMenu().click();
    await expect(app.items.menuEntry('New child')).toHaveAttribute('aria-keyshortcuts', 'c');
    await app.items.menuEntry('New child').click();
    await expect(form(app)).toHaveAccessibleName('New child');
    await expect(parentOf(app)).toContainText('Sync engine');
    await title(app).fill('Retry');
    await create(app).click();
    await expect(app.items.drawerTitle('Retry')).toBeVisible();
    expect((await itemsTitled(lif, 'Retry'))[0]).toMatchObject({ parentId: epic });
    await page.goBack();
    await expect(app.items.drawerTitle('Sync engine')).toBeVisible();

    await app.goto(`/items?item=${task}`);
    await app.items.drawerMenu().click();
    await expect(app.items.menuEntry('Delete')).toBeVisible();
    await expect(app.items.menuEntry('New child')).toHaveCount(0);
    await app.items.closeMenu();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(app.items.drawerTitle('Write the parser')).toBeVisible();
    await page.keyboard.press('c');
    await expect(page.getByRole('status').filter({ hasText: 'An item of type task has no children.' })).toBeVisible();
    await expect(form(app)).toHaveCount(0);

    if (viewport!.width < SIZES.tablet.width) return;
    await app.goto('/items');
    await app.items.rowMenu('Sync engine').click();
    await app.items.menuEntry('New child').click();
    await expect(parentOf(app)).toContainText('Sync engine');
  });

  test('after a create, closing the new item leaves the list at its whole width; the drawer closes as before', async ({ page, lif, app }) => {
    await lif.create('One row');
    await app.goto('/items');
    await expect(app.items.row(/One row/)).toBeVisible();
    const width = () => app.items.table().evaluate((table) => table.getBoundingClientRect().width);
    const whole = await width();
    await newItem(app, page).click();
    await title(app).fill('Made and dismissed');
    await page.keyboard.press('Enter');
    await expect(app.items.drawerTitle('Made and dismissed')).toBeVisible();
    await expect(form(app)).toHaveCount(0);
    await app.items.closeButton().click();
    await expect(app.items.drawer()).toHaveCount(0);
    await expect.poll(width).toBe(whole);
  });

  test('while the list is scoped to an item, "New item" and n preselect it as parent', async ({ page, lif, app }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    await lif.create('A part', { parent: epic });
    await app.goto(`/items?scope=${epic}`);
    await newItem(app, page).click();
    await expect(form(app)).toHaveAccessibleName('New item');
    await expect(parentOf(app)).toContainText('Sync engine');
    await page.keyboard.press('Escape');
    await expect(form(app)).toHaveCount(0);
    await page.keyboard.press('n');
    await expect(parentOf(app)).toContainText('Sync engine');
  });

  test('while the server is gone, "New item" is off with the reason and n says it', async ({ page, lif, app }) => {
    await lif.create('One row');
    await app.goto('/items');
    await expect(app.items.row(/One row/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(newItem(app, page)).toBeEnabled();
    await lif.stopServer();
    await expect(newItem(app, page)).toBeDisabled();
    await expect(newItem(app, page)).toHaveAttribute('title', 'The list may be out of date. Changes are paused.');
    await page.keyboard.press('n');
    await expect(form(app)).toHaveCount(0);
  });
});

test.describe('an empty store, short title lines and the row of a new item', () => {
  test('a store without any item says so and offers the first one; a filter that finds nothing does not', async ({ page, app, viewport }) => {
    await app.goto('/items');
    await expect(page.getByText('No items yet')).toBeVisible();
    await expect(page.getByTestId('section')).toHaveCount(0);
    await expect(page.getByText('or press n')).toHaveCount(viewport!.width < SIZES.tablet.width ? 0 : 1);
    // The second of the two: the one of the title line stands above the list.
    await page.getByRole('button', { name: 'New item', exact: true }).last().click();
    await expect(title(app)).toBeFocused();
    await expect(form(app)).toHaveAccessibleName('New item');

    await app.goto('/items?f.type=bug');
    await expect(page.getByRole('button', { name: 'New item', exact: true })).toHaveCount(1);
    await expect(page.getByText('No items yet')).toHaveCount(0);
  });

  test('an empty store does not stay on "Loading" when the server refuses writes or is gone', async ({ page, lif, app }) => {
    await page.route(/\/api\/graphql/, (route) => (isCreate(route.request()) ? route.fulfill({ status: 403, body: 'forbidden' }) : route.fallback()));
    await open(app);
    await title(app).fill('Refused');
    await create(app).click();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'read-only');
    await cancel(app).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();

    // Only the button of the title line is left, off.
    const emptyWithoutButton = async () => {
      await expect(page.getByText('No items yet')).toBeVisible();
      await expect(newItem(app, page)).toHaveCount(1);
    };
    await emptyWithoutButton();
    await lif.stopServer();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'stale');
    await emptyWithoutButton();
  });

  test('"New item" has its words where the title line has room, else the plus alone with its key in the tooltip', async ({ page, lif, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'a desktop window of several widths');
    const id = await lif.create('One row');
    const button = page.getByRole('button', { name: 'New item', exact: true });
    await app.goto('/items');
    await expect(button).toHaveText('New item');
    await page.setViewportSize({ width: 1110, height: 800 });
    await expect(button).toHaveText('New item');
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('One row')).toBeVisible();
    await expect(button).toHaveText('');
    await expect(button).toHaveAttribute('title', 'New item (n)');
  });

  test('the actions of a changed view take the whole second row of a short title line, under "New item"', async ({ page, lif, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'the line of a phone has its own order');
    await page.setViewportSize({ width: 1110, height: 800 });
    const id = await lif.create('A bug', { type: 'bug' });
    await app.goto(`/items?saved=ready&ready=1&f.type=bug&item=${id}`);
    const at = async (name: string) => (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    await expect(page.getByRole('button', { name: 'Discard' })).toBeVisible();
    const [add, save, discard] = [await at('New item'), await at('Save'), await at('Discard')];
    expect(save.y).toBeGreaterThanOrEqual(add.y + add.height);
    expect(discard.y).toBe(save.y);
    expect(discard.x + discard.width).toBeCloseTo(add.x + add.width, 0);
  });

  test('after a create the new row is whole in view beside its drawer', async ({ page, lif, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'the sheet of a phone covers the list');
    for (let n = 0; n < 30; n++) await lif.create(`Filler ${String(n).padStart(2, '0')}`);
    for (const width of [viewport!.width, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await open(app);
      await title(app).fill(`Zz last at ${width}`);
      await page.keyboard.press('Enter');
      await expect(app.items.drawerTitle(`Zz last at ${width}`)).toBeVisible();
      await expect.poll(() => rowHidden(app, `Zz last at ${width}`)).toBeLessThanOrEqual(0);
    }
  });
});

/** By how many px the row of `name` reaches out of the scroll box of the list. */
const rowHidden = (app: App, name: string) =>
  app.items.domRow(name).evaluate((row) => {
    const box = row.closest('[role="grid"]')!.parentElement!.getBoundingClientRect();
    const own = row.getBoundingClientRect();
    return Math.round(Math.max(own.bottom - box.bottom, box.top - own.top));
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

const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name, exact: typeof name === 'string' });
/** Opens the palette by its key, which a modal sheet of a phone lets through; the page has its title by then. */
async function find(page: Page, text = '') {
  await expect(page.locator('h1')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette(page).getByRole('combobox')).toBeFocused();
  if (text) await palette(page).getByRole('combobox').fill(text);
}

test.describe('the command palette starts a new item', () => {
  test('"New item" from any page and "New child" of the open item', async ({ page, lif, app }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    await app.goto('/trash');
    await expect(page.getByRole('heading', { name: 'Trash' })).toBeVisible();
    await find(page);
    await expect(palette(page).getByRole('group', { name: 'Create' }).getByRole('option')).toHaveCount(1);
    await option(page, /^New item/).click();
    await expect(title(app)).toBeFocused();
    await expect(form(app)).toHaveAccessibleName('New item');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/trash/);

    await app.goto(`/items?item=${epic}`);
    await expect(app.items.drawerTitle('Sync engine')).toBeVisible();
    await find(page);
    await expect(option(page, /^New child/)).toHaveAttribute('aria-keyshortcuts', 'c');
    await option(page, /^New child/).click();
    await expect(title(app)).toBeFocused();
    await expect(parentOf(app)).toContainText('Sync engine');
  });

  test('"add:" shows one row that carries the title and the type into the form', async ({ page, app }) => {
    await app.goto('/items');
    await find(page, 'add: “Fix login”');
    await expect(palette(page).getByRole('option')).toHaveCount(1);
    await expect(option(page, /^New item “Fix login”/)).toBeVisible();
    // `n` would open an empty form, not this one.
    await expect(option(page, /^New item “Fix login”/)).not.toHaveAttribute('aria-keyshortcuts');
    await page.keyboard.press('Enter');
    await expect(title(app)).toHaveValue('Fix login');
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: task');
    // Carried over by name, it counts as typed.
    await cancel(app).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();

    await find(page, 'add:Bug Fix login');
    await page.keyboard.press('Enter');
    await expect(title(app)).toHaveValue('Fix login');
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: bug');
  });

  test('"add:" with an unknown type or no title is a row that is off and says what is missing', async ({ page, app }) => {
    await app.goto('/items');
    await find(page, 'add:bugg Fix login');
    await expect(palette(page).getByRole('option')).toHaveCount(1);
    const row = palette(page).getByRole('option');
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(row).toHaveAccessibleDescription('There is no type “bugg”. Types: milestone, epic, feature, bug, task.');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toBeVisible();
    await palette(page).getByRole('combobox').fill('add:');
    await expect(row).toHaveAccessibleDescription('Type a title after “add:”.');
  });

  test('when nothing matches, the text becomes the title of a new item', async ({ page, app }) => {
    await app.goto('/items');
    await find(page, 'zzqx plan');
    await expect(palette(page).getByText('Nothing matches “zzqx plan”.')).toBeVisible();
    await expect(option(page, /^New item “zzqx plan”/)).not.toHaveAttribute('aria-keyshortcuts');
    await option(page, /^New item “zzqx plan”/).click();
    await expect(title(app)).toHaveValue('zzqx plan');
  });
});

test.describe('leaving, waiting and changing the list around the form', () => {
  for (const refuse of [false, true])
    test(`left during a slow create: the answer is told and the page stays (${refuse ? 'refused' : 'created'})`, async ({ page, lif, app }) => {
      const release = await holdCreate(page, refuse);
      await open(app);
      await title(app).fill('Slow one');
      await page.keyboard.press('Enter');
      await cancel(app).click();
      await page.getByRole('button', { name: 'Leave', exact: true }).click();
      await expect(form(app)).toHaveCount(0);
      release();
      await expect(page.getByText(refuse ? '“Slow one” was not created: the disk is full' : 'Created “Slow one”')).toBeVisible();
      await expect(page).not.toHaveURL(/item=|new=1/);
      expect(await itemsTitled(lif, 'Slow one')).toHaveLength(refuse ? 0 : 1);
    });

  test('Mod+S does nothing while the leave question is open', async ({ page, app }) => {
    const sent = creates(page);
    await open(app);
    await title(app).fill('Not yet');
    await cancel(app).click();
    await expect(app.edit.discardDialog()).toBeVisible();
    await page.keyboard.press('ControlOrMeta+s');
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(title(app)).toHaveValue('Not yet');
    expect(sent).toHaveLength(0);
  });

  test('a new search of the list keeps the form and what is typed', async ({ page, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'the sheet of a phone covers the list');
    await open(app);
    await title(app).fill('Still here');
    await app.items.drawer().getByRole('button', { name: 'Collapse' }).click();
    await page.getByRole('button', { name: 'Search this list' }).click();
    await page.getByRole('searchbox', { name: 'Search this list' }).fill('zzz');
    await expect(page).toHaveURL(/q=zzz/);
    await expect(page).toHaveURL(/new=1/);
    await expect(title(app)).toHaveValue('Still here');
    await expect(app.edit.discardDialog()).toHaveCount(0);
  });

  test('after a lost answer the form says whether the item is in the list, and opens it', async ({ page, lif, app }) => {
    // Lost before the server: nothing is written.
    await page.route(/\/api\/graphql/, (route) => (isCreate(route.request()) ? route.abort() : route.fallback()));
    await lif.create('Twin');
    const sent = creates(page);
    await open(app);
    await title(app).fill('Twin');
    await page.keyboard.press('Enter');
    // The item of that title that was there before the press does not count.
    await expect(message(app)).toContainText('It is not in the list so far.');
    const id = await lif.create('Twin');
    await expect(message(app)).toContainText(`${id} with this title is in the list now.`);
    await form(app).getByRole('button', { name: 'Open it' }).click();
    await expect(app.items.drawerTitle('Twin')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`item=${id}`));
    await expect(app.edit.discardDialog()).toHaveCount(0);
    expect(sent).toHaveLength(1);
  });

  test('"Open it" asks first when something was changed after the send', async ({ page, lif, app }) => {
    await page.route(/\/api\/graphql/, (route) => (isCreate(route.request()) ? route.abort() : route.fallback()));
    await open(app);
    await title(app).fill('Twin');
    await page.keyboard.press('Enter');
    await expect(message(app)).toContainText('It is not in the list so far.');
    const id = await lif.create('Twin');
    await title(app).fill('Twin, renamed');
    const openIt = form(app).getByRole('button', { name: 'Open it' });
    await openIt.click();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(title(app)).toHaveValue('Twin, renamed');
    await openIt.click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.items.drawerTitle('Twin')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`item=${id}`));
  });

  test('left between the answer and the new row: the item is told and the page stays', async ({ page, app }) => {
    // The row of the new item never reaches the list, so the form waits for it after the answer.
    await page.routeWebSocket(/graphql/, (socket) => {
      socket.connectToServer().onMessage((frame) => String(frame).includes('Late row') || socket.send(frame));
    });
    const release = await holdCreate(page);
    await open(app);
    await title(app).fill('Late row');
    await page.keyboard.press('Enter');
    await cancel(app).click();
    const question = page.getByRole('button', { name: 'Leave', exact: true });
    await expect(question).toBeVisible();
    release();
    // The answer takes the question along; from here nothing is left to ask.
    await expect(question).toHaveCount(0);
    await cancel(app).click();
    await expect(form(app)).toHaveCount(0);
    await expect(page.getByText('Created “Late row”')).toBeVisible();
    await expect(page).not.toHaveURL(/item=|new=1/);
  });

  test('"add:" fills an open form nobody typed in; over typed values it asks, then keeps all or starts anew', async ({ page, app }) => {
    await open(app);
    await find(page, 'add:bug Fix login');
    await page.keyboard.press('Enter');
    await expect(title(app)).toHaveValue('Fix login');
    await expect(title(app)).toBeFocused();
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: bug');
    await expect(app.edit.discardDialog()).toHaveCount(0);

    await app.edit.pick('Priority', 'high');
    await find(page, 'add: Another');
    await page.keyboard.press('Enter');
    await expect(app.edit.discardDialog()).toContainText('“Fix login” is not created yet.');
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(title(app)).toHaveValue('Fix login');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: high');

    await find(page, 'add: Another');
    await page.keyboard.press('Enter');
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(title(app)).toHaveValue('Another');
    await expect(title(app)).toBeFocused();
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: task');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: normal');
  });

  test('"New child" over an open form takes the parent, after the question when something is typed', async ({ page, lif, app, viewport }) => {
    test.skip(viewport!.width < SIZES.tablet.width, 'the sheet of a phone covers the list');
    await lif.create('Sync engine', { type: 'epic' });
    await lif.create('Web client', { type: 'epic' });
    await open(app);
    await app.items.drawer().getByRole('button', { name: 'Collapse' }).click();
    const childOf = async (name: string) => {
      await app.items.rowMenu(name).click();
      await app.items.menuEntry('New child').click();
    };
    await childOf('Sync engine');
    await expect(form(app)).toHaveAccessibleName('New child');
    await expect(parentOf(app)).toContainText('Sync engine');
    await expect(app.edit.discardDialog()).toHaveCount(0);

    await title(app).fill('Retry');
    await childOf('Web client');
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(parentOf(app)).toContainText('Sync engine');
    await expect(title(app)).toHaveValue('Retry');
    await childOf('Web client');
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(parentOf(app)).toContainText('Web client');
    await expect(title(app)).toHaveValue('');
  });

  test('a new start during a slow create asks to leave; the answer is told and the new form stays', async ({ page, app }) => {
    const release = await holdCreate(page);
    await open(app);
    await title(app).fill('Slow one');
    await page.keyboard.press('Enter');
    await find(page, 'add: Next one');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(title(app)).toHaveValue('Next one');
    release();
    await expect(page.getByText('Created “Slow one”')).toBeVisible();
    await expect(title(app)).toHaveValue('Next one');
    await expect(page).toHaveURL(/new=1/);
  });

  test('n and c do nothing over an edit form, a form of a new item and an open popover', async ({ page, lif, app, viewport }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    await app.goto(`/items?item=${epic}`);
    await app.items.drawer().getByRole('button', { name: 'Edit item' }).click();
    const edit = app.items.drawer().getByRole('form');
    await edit.getByRole('button', { name: 'Cancel' }).focus();
    await page.keyboard.press('n');
    await page.keyboard.press('c');
    await expect(edit.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await expect(page).not.toHaveURL(/new=1/);

    test.skip(viewport!.width < SIZES.tablet.width, 'the toolbar popover of a phone is a dialog');
    await app.goto('/items');
    await page.getByRole('button', { name: /^Filter/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').evaluate((box) => (box as HTMLElement).focus());
    await page.keyboard.press('n');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).not.toHaveURL(/new=1/);
  });

  test('the title has the focus and shows it when the form opens', async ({ app, page }) => {
    await app.goto('/items');
    // An empty list offers it too; this one is the title line's.
    await page.getByRole('button', { name: 'New item', exact: true }).first().click();
    await expect(title(app)).toBeFocused();
    expect(await title(app).evaluate((box) => [box.matches(':focus-visible'), getComputedStyle(box).outlineStyle])).toEqual([true, 'solid']);
  });
});

test.describe('create several items in a row', () => {
  const another = (app: App) => form(app).getByRole('checkbox', { name: 'Create another' });
  const line = (app: App) => form(app).locator('[aria-live="polite"][aria-atomic]');

  test('a series keeps type, priority, parent and tags; one press makes one item; Back does not walk through old forms', async ({ page, lif, app }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    await lif.create('Tagged', { tags: ['server'] });
    const sent = creates(page);
    await app.goto('/items');
    await expect(app.items.row(/Sync engine/)).toBeVisible();
    await page.evaluate((id) => history.pushState({}, '', `${location.pathname}?new=1&parent=${id}`), epic);
    await expect(title(app)).toBeFocused();
    await expect(another(app)).not.toBeChecked();
    // Reached and ticked by keyboard: it stands before Create.
    await cancel(app).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(another(app)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(another(app)).toBeChecked();

    await app.edit.pick('Type', 'bug');
    await app.edit.pick('Status', 'in-progress');
    await app.edit.pick('Priority', 'high');
    await form(app).getByRole('button', { name: 'Add tag' }).click();
    await app.edit.tagField().fill('server');
    await app.edit.option('server').click();
    await editor(app).click();
    await page.keyboard.type('Only of the first.');
    await title(app).fill('First');
    const release = await holdCreate(page);
    await title(app).press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ControlOrMeta+s');
    release();

    await expect(line(app)).toContainText('“First”');
    await expect(title(app)).toHaveValue('');
    await expect(title(app)).toBeFocused();
    await expect(another(app)).toBeChecked();
    await expect(editor(app)).not.toContainText('Only of the first.');
    for (const [field, value] of [['Type', 'bug'], ['Status', 'todo'], ['Priority', 'high']]) await expect(app.edit.menuButton(field!)).toHaveAccessibleName(`${field}: ${value}`);
    await expect(parentOf(app)).toContainText('Sync engine');
    await title(app).fill('Second');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(line(app)).toContainText('“Second”');
    await title(app).fill('Third');
    await create(app).dblclick();
    await expect(line(app)).toContainText('“Third”');

    expect(sent).toHaveLength(3);
    for (const name of ['First', 'Second', 'Third']) {
      const made = await itemsTitled(lif, name);
      expect(made).toHaveLength(1);
      expect(made[0]).toMatchObject({ type: 'bug', priority: 'high', tags: ['server'], parentId: epic, status: name === 'First' ? 'in-progress' : 'todo' });
      expect(made[0]!.body.trim()).toBe(name === 'First' ? 'Only of the first.' : '');
    }
    // Nothing typed: Back leaves without a question, and past all three forms at once.
    await page.goBack();
    await expect(form(app)).toHaveCount(0);
    await expect(app.edit.discardDialog()).toHaveCount(0);
    await expect(page).not.toHaveURL(/new=1|item=/);
  });

  test('"New child" goes on as "New child"; a changed parent is the one the next item keeps', async ({ page, lif, app }) => {
    const first = await lif.create('Sync engine', { type: 'epic' });
    const second = await lif.create('Search box', { type: 'epic' });
    await app.goto(`/items?item=${first}`);
    await app.items.drawer().getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'New child' }).click();
    await expect(form(app)).toHaveAccessibleName('New child');
    await another(app).check();
    await parentOf(app).getByRole('button', { name: 'Change parent' }).click();
    await page.keyboard.type('Search');
    await page.getByRole('option', { name: /Search box/ }).click();
    await title(app).fill('Moved over');
    await page.keyboard.press('Enter');
    await expect(line(app)).toContainText('“Moved over”');
    await expect(form(app)).toHaveAccessibleName('New child');
    await expect(parentOf(app)).toContainText('Search box');
    await expect(page).toHaveURL(new RegExp(`parent=${second}`));
    // The ID in the line opens the item; nothing is typed, so nothing is asked.
    const [made] = await itemsTitled(lif, 'Moved over');
    await line(app).getByRole('button', { name: made!.id }).click();
    await expect(app.items.drawerTitle('Moved over')).toBeVisible();
    await expect(app.edit.discardDialog()).toHaveCount(0);
  });

  test('a refused write and a lost answer keep every entry, start no next item and take the created line away until the next create', async ({ page, lif, app }) => {
    let answer: 'pass' | 'refuse' | 'lose' = 'pass';
    await page.route(/\/api\/graphql/, (route) => {
      if (!isCreate(route.request()) || answer === 'pass') return route.fallback();
      return answer === 'lose' ? route.abort() : route.fulfill({ json: { errors: [{ message: 'tag server is not allowed' }], data: null } });
    });
    const sent = creates(page);
    await open(app);
    await another(app).check();
    await app.edit.pick('Priority', 'low');
    await title(app).fill('Before');
    await page.keyboard.press('Enter');
    await expect(line(app)).toContainText('“Before”');
    await title(app).fill('Kept');
    const kept = async () => {
      await expect(title(app)).toHaveValue('Kept');
      await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: low');
      await expect(another(app)).toBeChecked();
      await expect(line(app)).toBeEmpty();
    };
    answer = 'refuse';
    await page.keyboard.press('Enter');
    await expect(message(app)).toContainText('tag server is not allowed');
    await kept();
    answer = 'lose';
    await create(app).click();
    await expect(message(app)).toContainText('No answer from the server.');
    await kept();
    expect(await itemsTitled(lif, 'Kept')).toHaveLength(0);

    // Narrow: "Cancel" and "Create again" stay one pair, the box above them.
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 568 });
    // The column becomes the sheet of a phone: the form mounts anew with its values and slides in, so its boxes are read until they hold.
    await expect(page.locator('[role="dialog"][data-swipe-direction]')).toBeVisible();
    await expect(async () => {
      const [box, back, go] = await Promise.all([another(app), cancel(app), create(app)].map(async (part) => (await part.boundingBox())!));
      expect(back!.y).toBe(go!.y);
      expect(box!.y).toBeLessThan(go!.y);
    }).toPass();
    await page.setViewportSize(size);

    // The line does not come back for the send, only with the next item.
    answer = 'pass';
    const release = await holdCreate(page);
    await create(app).click();
    await expect(form(app).getByRole('status')).toContainText('Creating');
    await expect(line(app)).toBeEmpty();
    release();
    await expect(line(app)).toContainText('“Kept”');
    expect(sent).toHaveLength(4);
  });

  test('a reload keeps the created line, the ticked box and the carried fields, and they still ask nothing', async ({ page, lif, app }) => {
    const epic = await lif.create('Sync engine', { type: 'epic' });
    await lif.create('Tagged', { tags: ['server'] });
    await open(app, `/items?new=1&parent=${epic}`);
    await another(app).check();
    await app.edit.pick('Type', 'bug');
    await app.edit.pick('Priority', 'high');
    await form(app).getByRole('button', { name: 'Add tag' }).click();
    await app.edit.tagField().fill('server');
    await app.edit.option('server').click();
    await title(app).fill('Before the reload');
    await title(app).press('Enter');
    await expect(line(app)).toContainText('“Before the reload”');

    await page.reload();
    await expect(line(app)).toContainText('“Before the reload”');
    await expect(another(app)).toBeChecked();
    for (const [field, value] of [['Type', 'bug'], ['Priority', 'high']]) await expect(app.edit.menuButton(field!)).toHaveAccessibleName(`${field}: ${value}`);
    await expect(form(app).getByRole('button', { name: 'Remove tag server' })).toBeVisible();
    await expect(parentOf(app)).toContainText('Sync engine');
    await cancel(app).click();
    await expect(form(app)).toHaveCount(0);
    await expect(app.edit.discardDialog()).toHaveCount(0);
  });
});
