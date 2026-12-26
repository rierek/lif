import type { Locator } from '@playwright/test';
import { test, expect } from './app';
import { answerBatchOnce } from './bulk';

// The bar in the room of the toolbar row: nothing moves, it stays one line, the focus stays in it, and its targets and panels fit (desk only).

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'desk only');
});

const top = async (locator: Locator) => Math.round((await locator.boundingBox())!.y);
const outline = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).outlineStyle);
const background = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
/** The element is what a press at its middle and 21 px above, below, left and right of it lands on: a 44 px target. */
const target44 = (locator: Locator) =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    return [[0, 0], [0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => el.contains(document.elementFromPoint(x + dx!, y + dy!)));
  });

test.describe('the bar and the list', () => {
  test('the list never moves: the bar takes the toolbar row, the result stands in it, a report lies over the list', async ({ page, lif, app }) => {
    const a = await lif.create('Ly A', { status: 'todo' });
    for (const title of ['Ly B', 'Ly C', 'Ly D']) await lif.create(title, { status: 'todo' });
    await app.goto('/items');
    const row = app.items.row('Ly C');
    const search = page.getByRole('button', { name: 'Search this list' });
    await expect(row).toBeVisible();
    const before = await top(row);
    await app.bulk.box('Ly A').check();
    await expect(app.bulk.count()).toHaveText('1 selected');
    await expect(search).toBeHidden();
    await expect(app.bulk.box('Ly A')).toBeFocused();
    expect(await top(row)).toBe(before);
    // A hovered row without a check does not look checked.
    await app.items.row('Ly B').hover();
    expect(await background(app.items.domRow('Ly B'))).not.toBe(await background(app.items.domRow('Ly A')));
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    expect(await top(row)).toBe(before);
    await answerBatchOnce(page, { code: 'VALIDATION_ERROR', failures: [{ id: a, code: 'VALIDATION_ERROR', message: 'status not allowed' }] }, 'refused');
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await expect(app.bulk.problem()).toBeVisible();
    expect(await top(row)).toBe(before);
    await app.bulk.dismiss().click();
    await app.bulk.clear().click();
    await expect(search).toBeVisible();
    expect(await top(row)).toBe(before);
  });

  test('a narrow list keeps the bar on one line: the last menus go into "More" and work from there', async ({ lif, app }) => {
    const id = await lif.create('Nw A', { status: 'todo' });
    await app.page.setViewportSize({ width: 1110, height: 800 });
    await app.goto('/items');
    // The docked drawer takes its room from the list.
    await app.items.row('Nw A').click();
    await expect(app.items.drawerTitle('Nw A')).toBeVisible();
    const toolbar = (await app.page.getByRole('button', { name: 'Search this list' }).boundingBox())!;
    await app.bulk.box('Nw A').check();
    await expect(app.bulk.more()).toBeVisible();
    const bar = (await app.bulk.bar().boundingBox())!;
    // One line: a second one would add a button's height.
    expect(bar.height).toBeLessThan(toolbar.height * 1.5);
    for (const button of await app.bulk.bar().getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width);
    }
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Blocking', exact: true }).click();
    await expect(app.bulk.linkField('Blocking')).toBeFocused();
    await app.page.keyboard.press('Escape');
    await app.page.keyboard.press('Escape');
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Priority', exact: true }).click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    await expect.poll(() => lif.run(['show', id, '--meta'])).toContain('priority: high');
  });

  test('when the menus go with the last checked row, the focus moves to Undo and shows', async ({ lif, app }) => {
    await lif.create('Fc A', { status: 'draft' });
    await app.goto('/items?f.status=draft');
    await app.bulk.box('Fc A').check();
    await app.bulk.action('Status').focus();
    await app.page.keyboard.press('Enter');
    await app.bulk.choice('todo').press('Enter');
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    await expect(app.bulk.action('Status')).toHaveCount(0);
    await expect(app.bulk.undo()).toBeFocused();
    expect(await outline(app.bulk.undo())).toBe('solid');
  });

  test('after Dismiss by keyboard the focus is on the count, with a ring', async ({ page, lif, app }) => {
    const a = await lif.create('Fd A', { status: 'todo' });
    await answerBatchOnce(page, { code: 'VALIDATION_ERROR', failures: [{ id: a, code: 'VALIDATION_ERROR', message: 'status not allowed' }] }, 'refused');
    await app.goto('/items');
    await app.bulk.box('Fd A').check();
    await app.bulk.action('Status').click();
    await app.bulk.choice('in-progress').click();
    await app.bulk.dismiss().press('Enter');
    await expect(app.bulk.count()).toBeFocused();
    expect(await outline(app.bulk.count())).toBe('solid');
  });

  test('the parent panel says what it leaves out at once, for all checked items, and its list covers nothing of the panel', async ({ lif, app }) => {
    for (const title of ['Pp A', 'Pp B', 'Pp C']) await lif.create(title, { type: 'task' });
    await app.goto('/items');
    for (const title of ['Pp A', 'Pp B', 'Pp C']) await app.bulk.box(title).check();
    await app.bulk.action('Parent').click();
    await expect(app.bulk.parentScope()).toContainText('cannot hold these 3 items');
    const field = await top(app.bulk.parentField());
    await app.bulk.parentField().fill('x');
    await expect(app.page.getByText('No matches')).toBeVisible();
    expect(await top(app.bulk.parentField())).toBe(field);
    const list = (await app.page.getByText('No matches').boundingBox())!;
    const foot = (await app.page.getByText('No parent').boundingBox())!;
    expect(list.y).toBeGreaterThan(foot.y + foot.height);
  });

  test('a panel with many tags stays low and scrolls inside', async ({ lif, app }) => {
    await lif.create('Mt A', { tags: Array.from({ length: 30 }, (_, n) => `tag-${n}`) });
    await app.goto('/items');
    await app.bulk.box('Mt A').check();
    await app.bulk.action('Tags').click();
    const panel = app.bulk.panel('Tags');
    expect((await panel.boundingBox())!.height).toBeLessThan(400);
    const last = app.bulk.removeTag('tag-9');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(app.bulk.tagField()).toBeInViewport();
  });
});

test.describe('touch on a tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1100 } });

  test('every box and every control of the bar is a 44 px target', async ({ lif, app }) => {
    await lif.create('Tc A', { status: 'todo' });
    await lif.create('Tc B', { status: 'todo' });
    await app.goto('/items');
    expect(await app.page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const label = (box: Locator) => box.locator('xpath=ancestor::label');
    expect(await target44(label(app.bulk.box('Tc A')))).toBe(true);
    expect(await target44(label(app.bulk.headerBox()))).toBe(true);
    await app.bulk.box('Tc A').tap();
    await app.bulk.action('Priority').tap();
    await app.bulk.choice('high').tap();
    await expect(app.bulk.done()).toHaveText(/\b1 item\b/);
    for (const control of [app.bulk.clear(), app.bulk.undo(), app.bulk.action('Status'), app.bulk.more()]) expect(await target44(control)).toBe(true);
    // Stacked in "More", one target must not cover the next.
    await app.bulk.more().tap();
    for (const name of ['Parent', 'Blocked by']) expect(await target44(app.page.getByRole('button', { name, exact: true }))).toBe(true);
  });
});

/** A text that is shown whole: nothing of it is cut off by its own box. */
const whole = (locator: Locator) => locator.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);

test.describe('the bar in a narrow list', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  const ids: string[] = [];

  test.beforeEach(async ({ lif, app }) => {
    ids.length = 0;
    for (const title of ['Ms A', 'Ms B']) ids.push(await lif.create(title, { status: 'todo' }));
    await lif.create('Ms epic', { type: 'epic', status: 'draft' });
    await app.goto('/items');
    // The docked drawer takes its room from the list.
    await app.items.row('Ms epic').click();
    await expect(app.items.drawerTitle('Ms epic')).toBeVisible();
    await app.bulk.box('Ms A').check();
    await app.bulk.box('Ms B').check();
  });

  test('count and result are never cut; what a new parent adds lies over the list', async ({ app }) => {
    // Not even the result fits the bar here: it stands over the list too.
    await app.page.setViewportSize({ width: 1110, height: 800 });
    const title = 'A new parent with a title far too long for the one line of the bar';
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Parent', exact: true }).click();
    await app.bulk.parentField().fill(title);
    await app.bulk.option(/^Create “A new parent/).click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    expect(await whole(app.bulk.count())).toBe(true);
    await expect(app.bulk.created()).toContainText(title);
    expect(await whole(app.bulk.created())).toBe(true);
    const bar = (await app.bulk.bar().boundingBox())!;
    expect((await app.bulk.created().boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await app.bulk.undo().click();
    await expect(app.bulk.done()).toHaveText('Undone 2 items');
    await expect(app.bulk.created()).toContainText('was kept');
    // The line is on screen, whole: the copy over the list.
    const line = app.bulk.bar().locator('[aria-hidden]', { hasText: 'Undone 2 items' });
    await expect(line).toBeInViewport({ ratio: 1 });
    // Escape takes the note away before it unchecks.
    await app.items.row('Ms A').focus();
    await app.page.keyboard.press('Escape');
    await expect(app.bulk.created()).toBeHidden();
    await expect(app.bulk.count()).toHaveText('2 selected');
  });

  test('a result line that lies over the column header can be dismissed', async ({ app }) => {
    await app.page.setViewportSize({ width: 1110, height: 800 });
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Priority', exact: true }).click();
    await app.bulk.choice('high').click();
    const line = app.bulk.bar().locator('[aria-hidden]', { hasText: 'Set priority of 2 items to high.' });
    await expect(line).toBeVisible();
    await app.bulk.dismiss().click();
    await expect(line).toHaveCount(0);
    await app.bulk.headerBox().click();
    await expect(app.bulk.count()).toHaveText('3 selected');
  });

  test('no menu moves when a result appears, and a pick from "More" leaves the focus on Undo', async ({ app }) => {
    const status = app.bulk.action('Status');
    const more = app.bulk.more();
    const before = [(await status.boundingBox())!.x, (await more.boundingBox())!.x];
    await more.click();
    await app.page.getByRole('button', { name: 'Priority', exact: true }).click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect(app.bulk.undo()).toBeFocused();
    expect([(await status.boundingBox())!.x, (await more.boundingBox())!.x]).toEqual(before);
  });

  test('a row that leaves the view does not close the picker open in "More"', async ({ lif, app }) => {
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Parent', exact: true }).click();
    await app.bulk.parentField().fill('typed so far');
    // Another writer deletes one of the checked items.
    lif.run(['delete', ids[1]!, '--force']);
    await expect(app.bulk.count()).toHaveText('1 selected');
    await expect(app.bulk.parentField()).toHaveValue('typed so far');
  });
});

test.describe('the report and the rows', () => {
  test('Escape closes the report before the checks; a focused row is not hidden under it', async ({ page, lif, app }) => {
    const titles = ['Er A', 'Er B', 'Er C', 'Er D', 'Er E', 'Er F'];
    const ids: string[] = [];
    for (const title of titles) ids.push(await lif.create(title, { status: 'todo' }));
    await app.goto('/items');
    // The server refuses every item, so the report is taller than several rows.
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      (route) =>
        /UpdateItems/.test(route.request().postData() ?? '')
          ? route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ data: null, errors: [{ message: 'refused', extensions: { code: 'CONFLICT', failures: ids.map((id) => ({ id, message: 'changed', code: 'CONFLICT' })), written: [], skipped: [] } }] })
            })
          : route.fallback()
    );
    await app.bulk.headerBox().click();
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.problem()).toBeVisible();
    const row = app.items.row('Er A');
    await row.focus();
    await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeVisible();
    const over = (await app.bulk.problem().boundingBox())!;
    const box = (await row.boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(over.y + over.height);
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(app.bulk.dismiss()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeHidden();
    await row.focus();
    await page.keyboard.press('Escape');
    await expect(app.bulk.problem()).toBeHidden();
    await expect(app.bulk.count()).toHaveText('6 selected');
    await page.keyboard.press('Escape');
    await expect(app.bulk.bar()).toBeHidden();
  });
});

test.describe('a stale list', () => {
  test.use({ viewport: { width: 820, height: 900 } });

  test('says why changes are off, whole and over the list', async ({ page, lif, app }) => {
    await lif.create('Sl A', { status: 'todo' });
    await page.route(
      (url) => url.pathname.endsWith('/api/graphql'),
      (route) =>
        /UpdateItems/.test(route.request().postData() ?? '')
          ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) })
          : route.fallback()
    );
    await app.goto('/items');
    await app.bulk.box('Sl A').check();
    await app.bulk.action('Priority').click();
    await app.bulk.choice('high').click();
    const reason = app.page.getByTestId('bulk-blocked');
    await expect(reason).toHaveText('The server refuses changes.');
    expect(await whole(reason)).toBe(true);
    const bar = (await app.bulk.bar().boundingBox())!;
    expect((await reason.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  });
});

test.describe('the bar beside a drawer on the narrowest desk', () => {
  // The narrowest window that docks the drawer beside the table, with the collapsed navigation.
  test.use({ viewport: { width: 910, height: 900 } });

  test('nothing of the bar leaves the room of the toolbar it replaces', async ({ lif, app }) => {
    await lif.create('Nd A', { status: 'todo' });
    await lif.create('Nd epic', { type: 'epic', status: 'draft' });
    await app.goto('/items');
    await app.items.row('Nd epic').click();
    await expect(app.items.drawerTitle('Nd epic')).toBeVisible();
    await app.bulk.box('Nd A').check();
    const inside = async () => {
      const bar = (await app.bulk.bar().boundingBox())!;
      for (const control of [app.bulk.count(), app.bulk.clear(), app.bulk.more()]) {
        const box = (await control.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width);
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
      }
    };
    await inside();
    await app.bulk.more().click();
    await app.page.getByRole('button', { name: 'Priority', exact: true }).click();
    await app.bulk.choice('high').click();
    await expect(app.bulk.undo()).toBeFocused();
    await inside();
  });
});
