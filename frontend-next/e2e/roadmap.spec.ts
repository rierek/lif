import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Route } from '@playwright/test';
import { test, expect } from './app';

// The Roadmap view of the items page (`/items?view=roadmap`): lines and their work as a tree, the keys, the side sheet, the settings in the URL,
// the switch between the views and the redirect of the old `/roadmap`.

async function seed(lif: { create: (title: string, opts?: { status?: string; type?: string; parent?: string }) => Promise<string> }) {
  const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  const epic = await lif.create('Epic Now', { type: 'epic', status: 'in-progress', parent: line });
  await lif.create('Task Open', { type: 'task', status: 'todo', parent: epic });
  await lif.create('Task Done', { type: 'task', status: 'completed', parent: epic });
  const old = await lif.create('Line Old', { type: 'milestone', status: 'completed' });
  await lif.create('Old Work', { type: 'task', status: 'completed', parent: old });
  return { line, epic };
}

test.describe('roadmap', () => {
  test('says that the archive could not be read, not that there is no milestone, and tries again', async ({ lif, app, page }) => {
    await lif.create('Line Old', { type: 'milestone', status: 'completed' });
    lif.run(['archive']);
    const refuseIds = (route: Route) => ((route.request().postData() ?? '').includes('query ItemIds') ? route.abort() : route.fallback());
    await page.route('**/api/graphql', refuseIds);
    await app.goto('/items?view=roadmap');
    const error = page.getByTestId('roadmap-error');
    await expect(error).toContainText('The archived milestones could not be read.');
    await expect(page.getByTestId('roadmap-empty')).toHaveCount(0);

    // The button leaves with its failure; one that comes again takes the focus, an answer gives it to the page title.
    const again = error.getByRole('button', { name: 'Try again' });
    await again.press('Enter');
    await expect(again).toBeFocused();
    await page.unroute('**/api/graphql', refuseIds);
    await again.press('Enter');
    await expect(page.getByTestId('roadmap-archived')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('says that every milestone is archived, not that there is none', async ({ lif, app, page }) => {
    await lif.create('Line Old', { type: 'milestone', status: 'completed' });
    lif.run(['archive']);
    await app.goto('/items?view=roadmap');
    await expect(page.getByTestId('roadmap-archived')).toHaveText('Every milestone is archived. The Archive holds them.');
    await expect(page.getByTestId('roadmap-empty')).toHaveCount(0);
  });

  test('does not say that everything is done while an item outside the lines is open', async ({ lif, app, page }) => {
    const line = await lif.create('Line Old', { type: 'milestone', status: 'completed' });
    await lif.create('Old Work', { type: 'task', status: 'completed', parent: line });
    const loose = await lif.create('Loose Work', { type: 'task', status: 'todo' });
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.row('Unscheduled')).toBeVisible();
    await expect(page.getByTestId('all-done')).toHaveCount(0);

    lif.run(['update', loose, '--status', 'completed']);
    await expect(page.getByTestId('all-done')).toBeVisible({ timeout: 15_000 });
  });
  test('the active line opens with its active epic; the closed line waits in its group; the done count is in the row', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.row('Line Now')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.roadmap.row('Epic Now')).toHaveAttribute('aria-expanded', 'true');
    await expect(app.roadmap.row('Task Open')).toBeVisible();
    await expect(app.roadmap.row('Line Old')).toHaveCount(0);
    await expect(app.roadmap.row('Completed')).toBeVisible();
    await expect(page.getByTestId('roadmap-summary')).toHaveCount(0); // the Summary line is gone
  });

  test('a blocked item shows the Blocked glyph in its own column; a free one leaves it empty', async ({ lif, app, page }) => {
    const { epic } = await seed(lif);
    const waiting = await lif.create('Task Waiting', { type: 'task', status: 'todo', parent: epic });
    const blocker = await lif.create('Blocker Task', { type: 'task', status: 'todo' });
    lif.run(['update', waiting, '--blocked-by', blocker]);
    await app.goto('/items?view=roadmap');
    await expect(page.getByRole('columnheader', { name: 'Blocked' })).toHaveCount(1);
    await expect(app.roadmap.row('Task Waiting').getByRole('img', { name: 'Blocked' })).toBeVisible();
    await expect(app.roadmap.row('Task Open').getByTestId('blocked')).toHaveCount(0);
  });

  test('the keys move and fold; ? opens the help with the keys', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap');
    const line = app.roadmap.row('Line Now');
    await line.focus();
    await page.keyboard.press('j');
    await expect(app.roadmap.row('Epic Now')).toBeFocused();
    await page.keyboard.press('h');
    await expect(app.roadmap.row('Epic Now')).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('l');
    await expect(app.roadmap.row('Epic Now')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('?');
    await expect(app.roadmap.help()).toBeVisible();
    await expect(app.roadmap.help()).toContainText('Move ten rows');
    await page.keyboard.press('Escape');
    await expect(app.roadmap.help()).toBeHidden();
  });

  test('a leaf opens in the side sheet; Back closes it and the focus returns to its row', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Task Open').click();
    await expect(page.getByRole('dialog', { name: 'Task Open' })).toBeVisible();
    expect(new URL(page.url()).searchParams.get('item')).not.toBeNull();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'Task Open' })).toBeHidden();
    await expect(app.roadmap.row('Task Open')).toBeFocused();
  });

  test('a line opens in the side sheet too: every item row opens its detail', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Line Now').click();
    await expect(page.getByRole('dialog', { name: 'Line Now' })).toBeVisible();
  });

  test('under a coarse pointer a row is 44 px high and a tap at its top edge still hits the toggle', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the coarse pointer is the touch of the phone project');
    await seed(lif);
    await app.goto('/items?view=roadmap');
    const epic = app.roadmap.row('Epic Now');
    const row = (await epic.boundingBox())!;
    const toggle = (await epic.getByRole('button', { name: 'Collapse Epic Now' }).boundingBox())!;
    expect(row.height).toBeGreaterThanOrEqual(44);
    await page.touchscreen.tap(toggle.x + toggle.width / 2, row.y + 2);
    await expect(epic).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('Progress is a View setting, on by default and in the URL when off; no Summary line', async ({ lif, app, page }, testInfo) => {
    const isPhone = testInfo.project.name === 'phone';
    await seed(lif);
    await app.goto('/items?view=roadmap');
    const grid = app.roadmap.grid();
    // The bar column gives way on a phone, so the columns are checked on the desk only; the setting and the URL on both.
    if (!isPhone) await expect(grid.getByRole('columnheader', { name: 'Progress' })).toHaveCount(1);
    if (!isPhone) await expect(grid.getByRole('progressbar').first()).toBeVisible();
    await app.roadmap.settings().click();
    await expect(app.roadmap.setting('Progress')).toHaveAttribute('aria-checked', 'true');
    await app.roadmap.setting('Progress').click();
    await expect(page).toHaveURL(/progress=0/);
    await page.keyboard.press('Escape');
    await expect(grid.getByRole('progressbar')).toHaveCount(0);
    await expect(grid.getByRole('columnheader', { name: 'Progress' })).toHaveCount(0);
    await expect(grid.getByRole('columnheader', { name: 'Done' })).toHaveCount(0);
    await expect(app.roadmap.row('Epic Now')).toBeVisible();
    await page.reload();
    await expect(app.roadmap.row('Epic Now')).toBeVisible();
    await expect(grid.getByRole('progressbar')).toHaveCount(0);
    await app.roadmap.settings().click();
    await expect(app.roadmap.setting('Progress')).toHaveAttribute('aria-checked', 'false');
    await app.roadmap.setting('Progress').click();
    await expect(page).not.toHaveURL(/progress=/);
    await page.keyboard.press('Escape');
    // The bar column gives way on a phone, so the columns are checked on the desk only; the setting and the URL on both.
    if (!isPhone) await expect(grid.getByRole('columnheader', { name: 'Progress' })).toHaveCount(1);
    if (!isPhone) await expect(grid.getByRole('progressbar').first()).toBeVisible();
  });

  test('hide done is a setting in the URL: it hides the done task and the closed group, and survives a reload', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap');
    const count = page.locator('[data-slot="result"]');
    await expect(count).toHaveText('6 items');
    await app.roadmap.settings().click();
    await app.roadmap.setting('Hide done').click();
    await expect(page).toHaveURL(/hidedone=1/);
    await page.keyboard.press('Escape');
    await expect(app.roadmap.row('Task Done')).toHaveCount(0);
    // The toolbar counts what the tree can show: the three open items.
    await expect(count).toHaveText('3 items');
    await page.reload();
    await expect(app.roadmap.row('Task Open')).toBeVisible();
    await expect(app.roadmap.row('Completed')).toHaveCount(0);
  });

  test('the view switch is one Back step and keeps the search; List is the page without a view parameter', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?q=Task');
    await expect(app.items.table()).toBeVisible();
    await expect(app.items.viewSwitch()).toHaveAccessibleName('View: List');
    await app.items.switchView('Roadmap');
    await expect(app.roadmap.grid()).toBeVisible();
    await expect(app.items.viewSwitch()).toHaveAccessibleName('View: Roadmap');
    expect(new URL(page.url()).searchParams.get('view')).toBe('roadmap');
    expect(new URL(page.url()).searchParams.get('q')).toBe('Task');
    await expect(app.roadmap.row('Task Open')).toBeVisible();
    await expect(app.roadmap.row('Line Old')).toHaveCount(0);
    await page.goBack();
    await expect(app.items.table()).toBeVisible();
    expect(new URL(page.url()).searchParams.get('view')).toBeNull();
    expect(new URL(page.url()).searchParams.get('q')).toBe('Task');
  });

  test('the Roadmap settings stay in the URL while List shows', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/items?view=roadmap&hidedone=1');
    await expect(app.roadmap.grid()).toBeVisible();
    await app.items.switchView('List');
    await expect(app.items.table()).toBeVisible();
    expect(new URL(page.url()).searchParams.get('hidedone')).toBe('1');
    expect(new URL(page.url()).searchParams.get('view')).toBeNull();
    await app.items.switchView('Roadmap');
    await expect(app.roadmap.row('Task Done')).toHaveCount(0);
  });

  test('a direct visit shows the header and the toolbar at once; only the tree waits for its code', async ({ lif, app, page }) => {
    await seed(lif);
    // Hold back the code of the Roadmap view until the toolbar is checked.
    let release!: () => void;
    // (The TypeScript lib of the project predates Promise.withResolvers.)
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/assets/roadmap-view-*.js', async (route) => {
      await held;
      await route.continue();
    });
    await app.goto('/items?view=roadmap');
    await expect(page.getByRole('heading', { level: 1, name: 'Items' })).toBeVisible();
    await expect(app.items.viewSwitch()).toHaveAccessibleName('View: Roadmap');
    await expect(page.getByRole('button', { name: 'View settings', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toBeVisible();
    await expect(app.roadmap.grid()).toHaveCount(0);
    release();
    await expect(app.roadmap.grid()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0);
  });

  test('beside the drawer at 1024 px no header and no "Unscheduled" is cut', async ({ lif, app, page }) => {
    await lif.create('Narrow loose task', { status: 'todo' });
    await page.setViewportSize({ width: 1024, height: 768 });
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Unscheduled').click();
    await app.roadmap.row('Narrow loose task').click();
    await expect(app.items.drawer()).toBeVisible();
    await expect(app.roadmap.grid()).toBeVisible();
    // Every text on screen in the header and in the group row has the width it needs.
    const cut = () =>
      app.roadmap.grid().evaluate((grid) =>
        [...grid.querySelectorAll<HTMLElement>('[role="columnheader"] span, [title="Unscheduled"], [title="Unscheduled"] span')]
          .filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth)
          .map((el) => el.textContent)
      );
    await expect.poll(cut).toEqual([]);
  });

  test('an old /roadmap link lands on the Roadmap view with its search keys; layout=list lands on List', async ({ lif, app, page }) => {
    await seed(lif);
    await app.goto('/roadmap?hidedone=1&q=Task');
    await expect(app.roadmap.grid()).toBeVisible();
    const url = new URL(page.url());
    expect(url.pathname.endsWith('/items')).toBe(true);
    expect(url.searchParams.get('view')).toBe('roadmap');
    expect(url.searchParams.get('hidedone')).toBe('1');
    expect(url.searchParams.get('q')).toBe('Task');
    await app.goto('/roadmap?layout=list');
    await expect(app.items.table()).toBeVisible();
    expect(new URL(page.url()).searchParams.get('view')).toBeNull();
    expect(new URL(page.url()).searchParams.has('layout')).toBe(false);
  });
});

test.describe('roadmap numbers', () => {
  test('the figures of each container are those of lif progress and follow another program without a reload', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone has no room for the progress columns');
    const { line, epic } = await seed(lif);
    const feature = await lif.create('Feature Nested', { type: 'feature', status: 'todo', parent: epic });
    const open = await lif.create('Nested Open', { type: 'task', status: 'todo', parent: feature });
    await lif.create('Nested Gone', { type: 'task', status: 'scrapped', parent: feature });
    await lif.create('Nested Archived', { type: 'task', status: 'completed', parent: feature });
    lif.run(['archive']);
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Line Now').waitFor();

    const same = async (title: string, id: string) => {
      const { completed, total, percent } = JSON.parse(lif.run(['progress', id, '--json'])) as { completed: number; total: number; percent: number };
      const row = app.roadmap.row(title);
      await expect(row.getByTitle(`${completed} of ${total} items done, archived ones included`)).toHaveText(`${completed}/${total}`);
      await expect(row.getByRole('gridcell', { name: `${percent}%`, exact: true })).toBeVisible();
    };
    await same('Line Now', line);
    await same('Epic Now', epic);

    // A group row stands for no item: the core has no number for it.
    await expect(app.roadmap.row('Completed').getByRole('progressbar')).toHaveCount(0);

    lif.update(open, { status: 'completed' });
    await expect(app.roadmap.row('Line Now').getByTitle('3 of 6 items done, archived ones included')).toBeVisible();
    await same('Line Now', line);
    await same('Epic Now', epic);
  });
});

test.describe('a parent loop in the files', () => {
  test('every view opens and the Roadmap shows the items of the loop once', async ({ lif, app, page }) => {
    await seed(lif);
    const first = await lif.create('Loop first', { type: 'epic', status: 'todo' });
    const second = await lif.create('Loop second', { type: 'feature', status: 'in-progress', parent: first });
    await lif.create('Below the loop', { type: 'task', status: 'todo', parent: second });
    // lif refuses the loop: only an edit of the file can make it.
    const file = join(lif.lifPath, readdirSync(lif.lifPath).find((name) => name.startsWith(first))!);
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^status:/m, `parent: ${second}\nstatus:`));
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));

    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Unscheduled').click();
    // IDs are made up anew, so either one heads the loop: open it.
    await app.roadmap.grid().getByRole('button', { name: /^Expand Loop / }).click();
    await expect(app.roadmap.row('Loop first')).toHaveCount(1);
    await expect(app.roadmap.row('Loop second')).toHaveCount(1);
    for (const path of ['/items', '/items?view=board', '/items?view=board&group=epic', `/items?view=waves&scope=${first}`, '/start', '/archive', `/items?item=${first}`]) {
      await app.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
      await expect(app.connection.root()).toHaveAttribute('data-state', 'live');
      await page.waitForTimeout(500);
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});
