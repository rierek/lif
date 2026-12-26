// Start (`/start`): what is in progress, what is blocked and why, what is ready. Figures and order are the CLI's own.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './app';
import type { LifCLI } from './fixtures';
import { ItemToolbarPage } from './pages';
import type { Page } from '@playwright/test';

const section = (page: Page, name: string) => page.locator('[data-start-section]').filter({ has: page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) }) });
const rowsOf = (page: Page, list: string) => page.getByRole('grid', { name: list, exact: true }).getByRole('row');
const titlesOf = (page: Page, list: string) => rowsOf(page, list).locator('[role="gridcell"]:nth-child(2)');

async function seed(lif: LifCLI) {
  const line = await lif.create('Release One', { type: 'milestone', status: 'in-progress' });
  const epic = await lif.create('Export Epic', { type: 'epic', status: 'todo', parent: line });
  const work = await lif.create('Write the export', { type: 'task', status: 'in-progress', parent: line });
  const blocker = await lif.create('Choose a format', { type: 'task', status: 'todo' });
  const waits = await lif.create('Export to CSV', { type: 'task', status: 'todo', parent: epic });
  await lif.create('Export to JSON', { type: 'task', status: 'todo', parent: epic });
  lif.run(['update', epic, '--blocked-by', blocker]);
  lif.run(['update', waits, '--blocked-by', blocker]);
  await lif.create('Quick fix', { type: 'bug', status: 'todo', priority: 'high' });
  await lif.create('Old chore', { type: 'task', status: 'completed', parent: line });
  return { line, epic, work, blocker, waits };
}

const nextIds = (lif: LifCLI) => (JSON.parse(lif.run(['list', '--ready', '--json'])) as { id: string }[]).map((item) => item.id);

test.describe('start', () => {
  test('/ opens Start; a home view opens instead; removing it brings Start back', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/');
    await expect(page).toHaveURL(app.url('/start'));
    await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();
    const setHome = async (home: string) => {
      const { views } = await lif.graphql<{ views: { version: string } }>('{ views { version } }');
      await lif.graphql(`mutation { setViews(views: [{id: "ready", name: "Ready", query: "ready=1"}], ${home} ifMatch: "${views.version}") { version } }`);
    };
    await setHome('home: "ready",');
    await app.goto('/');
    await expect(page).toHaveURL(/\/items\?.*ready/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ready' })).toBeVisible();
    await setHome('');
    await app.goto('/');
    await expect(page).toHaveURL(app.url('/start'));
  });

  test('ready lists what lif lists, in the order of lif next; only the first is "next"', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/start');
    const ids = nextIds(lif);
    expect(ids.length).toBeGreaterThan(1);
    const next = JSON.parse(lif.run(['next', '--json'])) as { id: string } | { item: { id: string } };
    expect(ids[0]).toBe('id' in next ? next.id : next.item.id);
    const list = rowsOf(page, 'Ready to start');
    await expect(list).toHaveCount(Math.min(ids.length, 5));
    await expect.poll(() => list.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-key')))).toEqual(ids.slice(0, 5));
    await expect(list.first()).toContainText('next');
    await expect(list.filter({ hasText: 'next' })).toHaveCount(1);
  });

  test('blocked names the blocker, which opens; a child of a listed epic is counted there, not listed', async ({ lif, app, page }) => {
    const { epic, blocker, waits } = await seed(lif);
    await app.goto('/start');
    const list = page.getByRole('grid', { name: 'Blocked' });
    // Export to JSON waits only through the epic: counted, not listed.
    await expect(list.locator(`[data-key="${epic}"]`)).toBeVisible();
    await expect(list.locator(`[data-key="${waits}"]`)).toBeVisible();
    await expect(list.getByText('Export to JSON')).toHaveCount(0);
    const cause = list.locator(`[data-cause="${epic}"]`);
    await expect(cause).toContainText('waits for “Choose a format”, holds back 2 items below it');
    await expect(cause).toContainText('todo');
    await cause.click();
    await expect(page.getByRole('dialog', { name: 'Choose a format' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('item')).toContain(blocker);
    await page.goBack();
    await expect(cause).toBeFocused();
  });

  test('in progress lists work before containers, with the figures of the Roadmap', async ({ lif, app, page }) => {
    const { line } = await seed(lif);
    await app.goto('/start');
    await expect(rowsOf(page, 'In progress')).toHaveCount(1);
    await expect(rowsOf(page, 'In progress')).toContainText('Write the export');
    const container = rowsOf(page, 'Containers in progress');
    await expect(container).toContainText('Release One');
    const { completed, total } = JSON.parse(lif.run(['progress', line, '--json'])) as { completed: number; total: number };
    await expect(container.getByTitle(`${completed} of ${total} items done, archived ones included`)).toHaveText(`${completed}/${total}`);
    await expect(section(page, 'In progress').getByRole('heading', { level: 2 })).toContainText('(2)');
  });

  test('a section shows five rows and the way to the rest', async ({ lif, app, page }) => {
    for (let i = 1; i <= 7; i++) await lif.create(`Ready ${i}`, { type: 'task', status: 'todo' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Ready to start')).toHaveCount(5);
    await page.getByRole('button', { name: 'Show all 7 in the list' }).click();
    await expect(page).toHaveURL(/\/items\?.*ready/);
    await expect(page.locator('[data-slot="result"]')).toContainText('7');
  });

  test('in progress shows 3 containers, blocked 5 items, each with a way to the rest', async ({ lif, app, page }) => {
    const blocker = await lif.create('Blocker', { type: 'task', status: 'todo' });
    for (let i = 1; i <= 4; i++) await lif.create(`Child ${i}`, { type: 'task', status: 'todo', parent: await lif.create(`Container ${i}`, { type: 'epic', status: 'in-progress' }) });
    for (let i = 1; i <= 6; i++) lif.run(['update', await lif.create(`Waits ${i}`, { type: 'task', status: 'todo' }), '--blocked-by', blocker]);
    await app.goto('/start');
    await expect(rowsOf(page, 'Containers in progress')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Show all 4 in the list' })).toBeVisible();
    await expect(section(page, 'Blocked').locator('[data-testid="item-row"]')).toHaveCount(5);
    await page.getByRole('button', { name: 'Show all blocked items in the list' }).click();
    await expect(page.locator('[data-slot="result"]')).toContainText('6');
  });

  test('a row opens the drawer on Start and closing it returns the focus to that row', async ({ lif, app, page }) => {
    const { work } = await seed(lif);
    await app.goto('/start');
    const row = rowsOf(page, 'In progress').first();
    await row.click();
    await expect(page.getByRole('dialog', { name: 'Write the export' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/lif/start');
    expect(new URL(page.url()).searchParams.get('item')).toContain(work);
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Write the export' })).toBeHidden();
    await expect(row).toBeFocused();
  });

  test('the keys move over the rows; each section is one tab stop', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'keys are the desk');
    await seed(lif);
    await app.goto('/start');
    await expect(rowsOf(page, 'Ready to start').first()).toBeVisible();
    await expect(page.getByRole('grid', { name: 'Blocked' })).toBeVisible();
    const all = page.locator('[data-start-view] [role="row"]');
    for (const name of ['In progress', 'Blocked', 'Ready to start']) await expect(section(page, name).locator('[role="row"][tabindex="0"]')).toHaveCount(1);
    await all.first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(all.nth(1)).toBeFocused();
    await page.keyboard.press('i');
    await expect(all.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(all.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(all.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(all.first()).toBeFocused();
  });

  test('R, the navigation and the palette lead to Start; Start is the first place', async ({ lif, app, page }, testInfo) => {
    await seed(lif);
    await app.goto('/items');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link').first()).toHaveAccessibleName('Start');
    if (testInfo.project.name === 'phone') {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Start' }).click();
      return void (await expect(page).toHaveURL(app.url('/start')));
    }
    await expect(app.items.table()).toBeVisible();
    await page.keyboard.press('Shift+R');
    await expect(page).toHaveURL(app.url('/start'));
    await app.goto('/items');
    await expect(app.items.table()).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox').fill('today');
    await page.getByRole('option', { name: /^Start/ }).click();
    await expect(page).toHaveURL(app.url('/start'));
  });

  test('an empty store and a finished one say so; nothing scrolls sideways', async ({ lif, app, page }) => {
    await app.goto('/start');
    await expect(page.getByRole('heading', { name: 'No items yet' })).toBeVisible();
    await lif.create('Only task', { type: 'task', status: 'completed' });
    await expect(page.getByRole('heading', { name: 'Everything is done' })).toBeVisible();
    await expect(page.getByText('All 1 item is finished.')).toBeVisible();
    await lif.create('A very long title of an item that goes on and on so that a narrow row has to cut it somewhere before its end', { type: 'task', status: 'todo' });
    for (const width of [1440, 834, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(rowsOf(page, 'Ready to start')).toHaveCount(1);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

  test('a saved link to the ready list opens the list as before', async ({ lif, app, page }) => {
    await seed(lif);
    for (const link of ['/items?ready=1', '/items?saved=ready&ready=1']) {
      await app.goto(link);
      await expect(app.items.row(/Quick fix/)).toBeVisible();
      await expect(app.items.row(/Export to CSV/)).toHaveCount(0);
    }
  });
});

/** Rewrites the stored visit so that Start was last seen `minutes` ago. */
const age = (page: Page, minutes: number) =>
  page.evaluate((ms) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('lif.start:'))!;
    const record = JSON.parse(localStorage.getItem(key)!) as { last: { at: number } };
    record.last.at -= ms;
    localStorage.setItem(key, JSON.stringify(record));
  }, minutes * 60_000);

/** A change no program of lif made: the text of the file, its times as they were. */
function editByHand(lif: LifCLI, id: string, find: string, put: string) {
  const file = readdirSync(lif.lifPath).find((name) => name.startsWith(id))!;
  const path = join(lif.lifPath, file);
  writeFileSync(path, readFileSync(path, 'utf8').replace(find, put));
}

const changed = (page: Page) => section(page, '(Changed|Latest)');

test.describe('start: changed since the last visit', () => {
  test('a first visit says so and shows the 5 latest changes', async ({ lif, app, page }) => {
    for (let i = 1; i <= 7; i++) await lif.create(`Early ${i}`, { type: 'task', status: 'draft' });
    await app.goto('/start');
    await expect(changed(page)).toContainText('This browser has not shown Start before.');
    await expect(rowsOf(page, 'Changed')).toHaveCount(5);
    await expect(rowsOf(page, 'Changed').filter({ hasText: 'new' })).toHaveCount(0);
    // Recorded now: a reload shows the latest changes without the sentence.
    await page.reload();
    await expect(changed(page).getByRole('heading')).toHaveText('Latest changes');
    await expect(rowsOf(page, 'Changed')).toHaveCount(5);
    await expect(changed(page)).not.toContainText('has not shown Start before');
  });

  test('after 30 minutes away it lists what is new or different, also after a hand edit, and keeps the list for the next half hour', async ({ lif, app, page, context }) => {
    const hand = await lif.create('Edited by hand', { type: 'task', status: 'todo' });
    const moved = await lif.create('Moves on', { type: 'task', status: 'todo' });
    await lif.create('Stays put', { type: 'task', status: 'todo' });
    const gone = await lif.create('Goes away', { type: 'task', status: 'todo' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(4);
    await app.goto('/items');
    await age(page, 31);
    editByHand(lif, hand, 'Edited by hand', 'Rewritten by hand');
    lif.update(moved, { status: 'in-progress' });
    lif.run(['delete', gone, '-f']);
    await lif.create('Brand new', { type: 'task', status: 'todo' });
    await app.goto('/start');
    const rows = rowsOf(page, 'Changed');
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: 'Brand new' })).toContainText('new');
    await expect(rows.filter({ hasText: 'Moves on' })).toContainText('was todo');
    await expect(rows.filter({ hasText: 'Rewritten by hand' })).toContainText('edited');
    await expect(changed(page)).toContainText('1 new, 1 with another status, 1 edited, 1 archived or deleted');
    await expect(changed(page).getByRole('heading')).toContainText(/Changed since \d{4}-\d{2}-\d{2} \d{2}:\d{2}\s*\(3\)/);

    await page.reload();
    await expect(rows).toHaveCount(3);
    const second = await context.newPage();
    await second.goto(app.url('/start'));
    await expect(rowsOf(second, 'Changed')).toHaveCount(3);
  });

  test('rows do not move while the pointer or the focus is in the section', async ({ lif, app, page }) => {
    await lif.create('Seen', { type: 'task', status: 'todo' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(1);
    await app.goto('/items');
    await age(page, 31);
    await lif.create('While away', { type: 'task', status: 'todo' });
    await app.goto('/start');
    const rows = rowsOf(page, 'Changed');
    await expect(rows).toHaveCount(1);
    if (test.info().project.name === 'phone') await rows.first().focus();
    else await rows.first().hover();
    await lif.create('Just now', { type: 'task', status: 'todo' });
    await expect(changed(page).getByRole('heading')).toContainText('(2)');
    await expect(rows).toHaveCount(1);
    await page.getByRole('heading', { level: 1 }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: 'Just now' })).toHaveCount(1);
  });

  test('"Show N more" opens the rest in place', async ({ lif, app, page }) => {
    await lif.create('Seen', { type: 'task', status: 'todo' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(1);
    await app.goto('/items');
    await age(page, 31);
    for (let i = 1; i <= 8; i++) await lif.create(`Later ${i}`, { type: 'task', status: 'draft' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(5);
    await changed(page).getByRole('button', { name: 'Show 3 more' }).click();
    await expect(rowsOf(page, 'Changed')).toHaveCount(8);
  });
});

test.describe('start: quick capture', () => {
  test('one tap on "New item" opens the form on Start with the focus in the title; Back and Cancel return to Start', async ({ lif, app, page }, testInfo) => {
    await lif.create('Already there', { type: 'task', status: 'todo' });
    await app.goto('/start');
    const button = page.getByRole('button', { name: 'New item', exact: true });
    const press = () => (testInfo.project.name === 'phone' ? button.tap() : button.click());
    const title = page.getByRole('dialog').getByRole('textbox', { name: 'Title' });

    await press();
    await expect(title).toBeFocused();
    expect(new URL(page.url()).pathname).toBe('/lif/start');
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(app.url('/start'));

    await press();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(app.url('/start'));

    await press();
    await title.fill('Caught in passing');
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Caught in passing' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/lif/start');
  });
});

test.describe('start: after the list', () => {
  test('a filtered list leaves no row behind in "Ready to start", also while the server is away', async ({ lif, app, page }) => {
    await lif.create('Foo draft', { type: 'task', status: 'draft' });
    await lif.create('Foo done', { type: 'task', status: 'completed' });
    await lif.create('Real work', { type: 'task', status: 'todo' });
    // Start first, so that its code is there when the server is not.
    await app.goto('/start');
    await expect(rowsOf(page, 'Ready to start')).toHaveCount(1);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Items' }).click();
    await (await new ItemToolbarPage(page).openSearch()).fill('Foo');
    await expect(app.items.row(/Foo draft/)).toBeVisible();
    await expect(app.items.row(/Real work/)).toHaveCount(0);
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale');
    await nav.getByRole('link', { name: 'Start' }).click();
    await expect(section(page, 'Ready to start').getByRole('status')).toHaveText('Loading the ready items');
    await expect(rowsOf(page, 'Ready to start')).toHaveCount(0);
    await lif.startServer();
    await expect(rowsOf(page, 'Ready to start')).toHaveCount(1);
    await expect(rowsOf(page, 'Ready to start')).toContainText('Real work');
  });
});

test.describe('start: the server comes and goes', () => {
  test('"Changed" answers once the server is back, also when Start was opened without it', async ({ lif, app, page }) => {
    await lif.create('Some work', { type: 'task', status: 'todo' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(1);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await nav.getByRole('link', { name: 'Items' }).click();
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale');
    await nav.getByRole('link', { name: 'Start' }).click();
    await expect(changed(page).getByRole('status')).toHaveText('Loading the changes');
    await lif.startServer();
    await expect(rowsOf(page, 'Changed')).toHaveCount(1);
  });
});

test.describe('start: a list that did not load', () => {
  test('"Try again" of "Ready to start" gives the focus it held to the first row', async ({ lif, app, page }) => {
    await lif.create('Ready work', { type: 'task', status: 'todo' });
    // The first question for the ready items gets an error, as a server that cannot read them would answer.
    let refused = false;
    await page.routeWebSocket(
      () => true,
      (ws) => {
        const server = ws.connectToServer();
        ws.onMessage((raw) => {
          const sent = JSON.parse(String(raw)) as { id?: string; type: string; payload?: { variables?: { filter?: { ready?: boolean } } } };
          if (!refused && sent.type === 'subscribe' && sent.payload?.variables?.filter?.ready) {
            refused = true;
            ws.send(JSON.stringify({ id: sent.id, type: 'error', payload: [{ message: 'busy' }] }));
          } else server.send(raw);
        });
        server.onMessage((raw) => ws.send(raw));
      }
    );
    await app.goto('/start');
    await section(page, 'Ready to start').getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(rowsOf(page, 'Ready to start')).toBeFocused();
  });

  test('a failure that clears by itself takes no focus from a person who clicked elsewhere after "Try again"', async ({ lif, app, page }) => {
    const blocker = await lif.create('Choose a format', { type: 'task', status: 'todo' });
    lif.run(['update', await lif.create('Export', { type: 'task', status: 'todo' }), '--blocked-by', blocker]);
    let refusing = true;
    let asked = 0;
    await page.route('**/api/graphql', (route) => {
      if (!(route.request().postData() ?? '').includes('query BlockedCauses') || !refusing) return route.fallback();
      asked++;
      return route.fulfill({ json: { errors: [{ message: 'busy' }] } });
    });
    await app.goto('/start');
    const again = section(page, 'Blocked').getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    const before = asked;
    await again.press('Enter');
    await expect.poll(() => asked).toBeGreaterThan(before);
    await expect(again).toBeFocused();
    await page.getByRole('heading', { level: 1, name: 'Start' }).click();
    // Another change asks again, and the server answers.
    refusing = false;
    await lif.create('One more', { type: 'task', status: 'todo' });
    await expect(rowsOf(page, 'Blocked').first()).toBeVisible();
    await expect(again).toHaveCount(0);
    await expect(page.locator('body')).toBeFocused();
  });

  test('the heading of the changes is "Latest changes" at once on a first visit, "Changed" on a later one', async ({ lif, app, page }) => {
    await lif.create('Some work', { type: 'task', status: 'todo' });
    // The name of the project never comes: the heading stands on what the browser holds.
    await page.route('**/api/graphql', (route) => ((route.request().postData() ?? '').includes('query ProjectName') ? new Promise<void>(() => {}) : route.fallback()));
    await app.goto('/start');
    await expect(changed(page).getByRole('heading')).toHaveText('Latest changes');
    await page.evaluate(() => {
      const root = new URL(document.baseURI).pathname.replace(/\/$/, '') || '/';
      localStorage.setItem(`lif.start:${root}:demo`, JSON.stringify({ base: null, last: { at: Date.now() - 3_600_000, rows: {} } }));
    });
    await page.reload();
    await expect(changed(page).getByRole('heading')).toHaveText('Changed');
  });
});

test.describe('start: first visit', () => {
  test('rows stay under the focus on the first visit too', async ({ lif, app, page }) => {
    for (let i = 1; i <= 6; i++) await lif.create(`Early ${i}`, { type: 'task', status: 'draft' });
    await app.goto('/start');
    const rows = rowsOf(page, 'Changed');
    await expect(rows).toHaveCount(5);
    const titles = await titlesOf(page, 'Changed').allTextContents();
    await rows.last().focus();
    for (let i = 1; i <= 3; i++) await lif.create(`Later ${i}`, { type: 'task', status: 'draft' });
    await expect(section(page, 'In progress')).toBeVisible();
    await expect.poll(() => lif.graphql<{ items: unknown[] }>('{ items { id } }').then((data) => data.items.length)).toBe(9);
    await page.waitForTimeout(500);
    await expect(titlesOf(page, 'Changed')).toHaveText(titles);
    await expect(rows.last()).toBeFocused();
  });
});

test.describe('start: blocked below the archive', () => {
  test('a child of an archived, reopened epic is listed with the blocker it inherits', async ({ lif, app, page }) => {
    const blocker = await lif.create('Sign the contract', { type: 'task', status: 'todo' });
    const epic = await lif.create('Shelved epic', { type: 'epic', status: 'completed' });
    await lif.create('Child of the shelf', { type: 'task', status: 'todo', parent: epic });
    lif.run(['archive']);
    lif.update(epic, { status: 'todo' });
    lif.run(['update', epic, '--blocked-by', blocker]);
    await app.goto('/start');
    await expect(page.getByRole('grid', { name: 'Blocked' })).toContainText('Child of the shelf');
    await expect(page.getByRole('grid', { name: 'Blocked' })).toContainText('waits for “Sign the contract”');
  });
});

test.describe('start: one count', () => {
  test('"Nothing is ready" names the number of the Blocked heading', async ({ lif, app, page }) => {
    const blocker = await lif.create('Blocker', { type: 'task', status: 'draft' });
    const epic = await lif.create('Held epic', { type: 'epic', status: 'draft' });
    for (const title of ['Below one', 'Below two']) await lif.create(title, { type: 'task', status: 'draft', parent: epic });
    lif.run(['update', epic, '--blocked-by', blocker]);
    await app.goto('/start');
    await expect(section(page, 'Blocked').getByRole('heading')).toContainText('(1)');
    await expect(section(page, 'Ready to start')).toContainText('Nothing is ready to start. 1 item is blocked.');
  });
});

test.describe('start: show more', () => {
  test('"Show N more" of a held section focuses the first row it opens', async ({ lif, app, page }) => {
    await lif.create('Seen', { type: 'task', status: 'draft' });
    await app.goto('/start');
    await expect(rowsOf(page, 'Changed')).toHaveCount(1);
    await app.goto('/items');
    await age(page, 31);
    await lif.create('While away', { type: 'task', status: 'draft' });
    await app.goto('/start');
    await rowsOf(page, 'Changed').first().focus();
    for (let i = 1; i <= 5; i++) await lif.create(`Just now ${i}`, { type: 'task', status: 'draft' });
    await changed(page).getByRole('button', { name: 'Show 5 more' }).click();
    await expect(rowsOf(page, 'Changed')).toHaveCount(6);
    await expect(rowsOf(page, 'Changed').nth(1)).toBeFocused();
  });
});

test.describe('start: columns and causes', () => {
  const long = 'Import and export of items from and to other trackers';

  test('a container row keeps the ID and status of the work rows in place, and the room of its numbers', async ({ lif, app, page }, testInfo) => {
    await lif.create('A piece of work', { type: 'task', status: 'in-progress' });
    const epic = await lif.create(long, { type: 'epic', status: 'in-progress' });
    await lif.create('Inside', { type: 'task', status: 'todo', parent: epic });
    await app.goto('/start');
    const work = rowsOf(page, 'In progress').first();
    const container = rowsOf(page, 'Containers in progress').first();
    await expect(container).toContainText('0/1');
    // ID, status and menu are the last cells but one (the blocked glyph between them).
    const columns = (row: typeof work) => row.locator(':scope > [role="gridcell"]').evaluateAll((cells) => cells.slice(-4).map((cell) => Math.round(cell.getBoundingClientRect().x)));
    expect(await columns(container)).toEqual(await columns(work));
    if (testInfo.project.name === 'phone') await expect(container.getByRole('progressbar')).toBeHidden();
    else await expect(container.getByRole('progressbar')).toBeVisible();
  });

  test('a cause is never cut: a long blocker and what it holds back stand in full', async ({ lif, app, page }) => {
    const blocker = await lif.create('Decide on the role model: owners, editors, readers and what each may change', { type: 'task', status: 'todo' });
    const epic = await lif.create('Roles', { type: 'epic', status: 'todo' });
    await lif.create('Inside', { type: 'task', status: 'todo', parent: epic });
    lif.run(['update', epic, '--blocked-by', blocker]);
    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await app.goto('/start');
      const text = page.getByTestId('cause-row').locator('[role="gridcell"]').nth(1);
      await expect(text).toContainText('what each may change”, holds back 1 item below it');
      expect(await text.evaluate((cell) => cell.scrollWidth - cell.clientWidth)).toBeLessThanOrEqual(0);
      expect(await page.getByTestId('cause-row').evaluate((row) => row.scrollHeight - row.clientHeight)).toBeLessThanOrEqual(0);
    }
  });

  test('on a phone the chips keep their words', async ({ lif, app, page }) => {
    await lif.create('A rather long title of the one ready item with a high priority', { type: 'task', status: 'todo', priority: 'high' });
    await page.setViewportSize({ width: 390, height: 844 });
    await app.goto('/start');
    const row = rowsOf(page, 'Ready to start').first();
    for (const word of ['next', 'high']) await expect(row.getByText(word, { exact: true })).toBeVisible();
    // The labels stand on a line of their own, below a title that has the row's width.
    const title = row.locator('[role="gridcell"]').filter({ hasText: 'A rather long title' });
    const [above, below] = [(await title.boundingBox())!, (await row.getByText('next', { exact: true }).boundingBox())!];
    expect(below.y).toBeGreaterThanOrEqual(above.y + above.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('start: move by menu', () => {
  test('a row and a container row offer "Move to parent…" and no hand order; the move keeps the focus on Start', async ({ lif, app, page }) => {
    const epic = await lif.create('New home', { type: 'epic', status: 'todo' });
    await lif.create('Lost task', { type: 'task', status: 'in-progress' });
    const holder = await lif.create('Holder', { type: 'feature', status: 'in-progress' });
    await lif.create('Held', { type: 'task', status: 'todo', parent: holder });
    await app.goto('/start');
    for (const list of ['Containers in progress', 'In progress']) {
      await rowsOf(page, list).first().getByRole('button', { name: /^Actions for / }).click();
      await expect(page.getByRole('menuitem', { name: 'Move to parent…' })).toBeEnabled();
      await expect(page.getByRole('menuitem', { name: 'Move', exact: true })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await rowsOf(page, 'In progress').first().getByRole('button', { name: /^Actions for / }).click();
    await page.getByRole('menuitem', { name: 'Move to parent…' }).click();
    await page.getByRole('option', { name: /New home/ }).click();
    await expect.poll(() => lif.graphql<{ items: { parentId: string | null }[] }>('{ items(filter: { search: "Lost" }) { parentId } }').then((d) => d.items[0]?.parentId)).toBe(epic);
    await expect(page).toHaveURL(app.url('/start'));
    await expect(rowsOf(page, 'In progress').first()).toContainText('Lost task');
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-start-view]') !== null)).toBe(true);
  });
});
