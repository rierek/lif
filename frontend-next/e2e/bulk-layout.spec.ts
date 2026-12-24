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
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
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
    await app.page.setViewportSize({ width: 1024, height: 800 });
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
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    await expect.poll(() => lif.run(['show', id, '--meta'])).toContain('priority: high');
  });

  test('when the menus go with the last checked row, the focus moves to Undo and shows', async ({ lif, app }) => {
    await lif.create('Fc A', { status: 'draft' });
    await app.goto('/items?f.status=draft');
    await app.bulk.box('Fc A').check();
    await app.bulk.action('Status').focus();
    await app.page.keyboard.press('Enter');
    await app.bulk.choice('todo').press('Enter');
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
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
    await expect(app.bulk.done()).toHaveText('Changed 1 item');
    for (const control of [app.bulk.clear(), app.bulk.undo(), app.bulk.action('Status'), app.bulk.more()]) expect(await target44(control)).toBe(true);
    // Stacked in "More", one target must not cover the next.
    await app.bulk.more().tap();
    for (const name of ['Parent', 'Blocked by']) expect(await target44(app.page.getByRole('button', { name, exact: true }))).toBe(true);
  });
});
