// Start (`/start`): what is in progress, what is blocked and why, what is ready. Figures and order are the CLI's own.
import { test, expect } from './app';
import type { LifCLI } from './fixtures';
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
    await page.keyboard.press('k');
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
