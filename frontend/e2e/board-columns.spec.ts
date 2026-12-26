import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app';
import { columnEntry, columnHead } from './pages';

// The columns of the Board against the real server: their order, their menus, hiding them and the Status filter. A test names the
// criterion of the build contract it shows.

const heads = (page: Page) => page.getByTestId('board-head');
const strip = (page: Page) => page.getByRole('group', { name: 'Status' }).locator('button[aria-pressed]');
const view = (page: Page) => new URL(page.url()).searchParams;
const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const names = async (page: Page) => (await heads(page).getByRole('button').evaluateAll((all) => all.map((head) => head.getAttribute('data-column-head'))));

// The statuses of the owner's project: two of its own behind the five built in ones.
test.use({ lifConfigExtra: 'statuses:\n  - name: to-review\n    color: blue\n  - name: accepted\n    color: teal\n' });

const FLOW = ['draft', 'todo', 'in-progress', 'to-review', 'accepted', 'completed', 'scrapped'];

test.describe('desk', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desktop only');
  });

  test('criteria 1 and 10: without a setting the columns stand in the flow of work, each with ⌄ without hover, and no address setting', async ({ page, lif, app }) => {
    await lif.create('demo-alpha', { status: 'in-progress' });
    await app.goto('/items?view=board');
    await expect.poll(() => names(page)).toEqual(FLOW);
    for (const status of FLOW) await expect(columnHead(page, status).locator('svg.lucide-chevron-down')).toBeVisible();
    expect(view(page).getAll('statusorder')).toEqual([]);
  });

  test('criteria 2 and 3: "Move right" goes past the next shown column, keeps the focus, is said and survives a reload; the default order leaves the address', async ({ page, lif, app }) => {
    await lif.create('demo-alpha', { status: 'draft' });
    await app.goto('/items?view=board&hidecol=todo');
    await (await columnEntry(page, 'draft', 'Move right')).click();
    await expect.poll(() => names(page)).toEqual(['in-progress', 'draft', ...FLOW.slice(3)]);
    await expect(columnHead(page, 'draft')).toBeFocused();
    await expect(said(page, 'draft is now column 2 of 6.')).toHaveCount(1);
    expect(view(page).getAll('statusorder')).toEqual(['in-progress', 'todo', 'draft', 'to-review', 'accepted', 'completed', 'scrapped']);
    await page.reload();
    await expect.poll(() => names(page)).toEqual(['in-progress', 'draft', ...FLOW.slice(3)]);
    // Back again: the hidden "todo" kept its place, so the address is clean.
    await (await columnEntry(page, 'draft', 'Move left')).click();
    await expect.poll(() => names(page)).toEqual(['draft', 'in-progress', ...FLOW.slice(3)]);
    await expect.poll(() => view(page).getAll('statusorder')).toEqual([]);
    await app.goto('/items?view=board');
    await expect(await columnEntry(page, 'draft', 'Move left')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(await columnEntry(page, 'scrapped', 'Move right')).toBeDisabled();
  });

  test('criterion 3: a saved view holds the order, and another order marks it as changed', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    const query = ['view=board', ...['todo', 'draft', ...FLOW.slice(2)].map((status) => `statusorder=${status}`)].join('&');
    writeFileSync(join(lif.lifPath, 'views.yml'), `views:\n  - id: flow\n    name: "My flow"\n    query: "${query}"\n`);
    await app.goto(`/items?${query}&saved=flow`);
    await expect.poll(() => names(page)).toEqual(['todo', 'draft', ...FLOW.slice(2)]);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('My flow');
    await expect(page.locator('main h1').getByText('Changed', { exact: true })).toHaveCount(0);
    await (await columnEntry(page, 'draft', 'Move right')).click();
    await expect(page.locator('main h1').getByText('Changed', { exact: true })).toBeVisible();
  });

  test('criterion 4: "Hide column" takes the column, the button beside the view offers it again, and the last one stays', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await app.goto('/items?view=board');
    await (await columnEntry(page, 'to-review', 'Hide column')).click();
    await expect(heads(page)).toHaveCount(6);
    await expect(columnHead(page, 'accepted')).toBeFocused();
    expect(view(page).getAll('hidecol')).toEqual(['to-review']);
    // The last column hidden: the focus goes to the one before.
    await (await columnEntry(page, 'scrapped', 'Hide column')).click();
    await expect(columnHead(page, 'completed')).toBeFocused();
    await page.getByRole('button', { name: '5 of 7 columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'to-review' }).click();
    await page.keyboard.press('Escape');
    await expect(heads(page)).toHaveCount(6);
    await app.goto(`/items?view=board&${FLOW.filter((status) => status !== 'todo').map((status) => `hidecol=${status}`).join('&')}`);
    const hide = await columnEntry(page, 'todo', 'Hide column');
    await expect(hide).toBeDisabled();
    await expect(hide).toHaveAccessibleDescription('The last column stays.');
  });

  test('criterion 5: a Status filter shows only the columns it lets through, and closing its chip brings all back', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await app.goto('/items?view=board&f.status=todo&f.status=draft&hidecol=draft');
    await expect.poll(() => names(page)).toEqual(['todo']);
    await app.goto('/items?view=board&f.status=todo&f.status=draft');
    await expect.poll(() => names(page)).toEqual(['draft', 'todo']);
    await page.getByRole('button', { name: 'Show all Status' }).click();
    await expect.poll(() => names(page)).toEqual(FLOW);
  });

  test('criterion 7: a column is 15 to 22 rem wide, and the board scrolls sideways when the columns do not fit', async ({ page, lif, app }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await lif.create('demo-alpha');
    const widths = () => heads(page).evaluateAll((all) => [...new Set(all.map((head) => Math.round(head.getBoundingClientRect().width)))]);
    await app.goto('/items?view=board');
    await expect.poll(widths).toEqual([240]);
    expect(await page.locator('[data-board]').evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
    await app.goto('/items?view=board&f.status=todo&f.status=draft');
    await expect.poll(widths).toEqual([352]);
  });

  test('the column heads are one tab stop with the arrows between them; the arrow down opens the menu', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await app.goto('/items?view=board');
    await expect(heads(page).locator('button[tabindex="0"]')).toHaveCount(1);
    await columnHead(page, 'draft').focus();
    await page.keyboard.press('ArrowRight');
    await expect(columnHead(page, 'todo')).toBeFocused();
    await page.keyboard.press('End');
    await expect(columnHead(page, 'scrapped')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menuitem', { name: 'Move left' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(columnHead(page, 'completed')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-board-target]:focus')).toHaveCount(1);
  });

  test('"Show all in the list" of a column menu lists its status, newest first', async ({ page, lif, app }) => {
    await lif.create('demo-alpha', { status: 'in-progress' });
    await app.goto('/items?view=board');
    await (await columnEntry(page, 'in-progress', 'Show all in the list')).click();
    await expect.poll(() => view(page).get('view')).toBeNull();
    expect(view(page).getAll('f.status')).toEqual(['in-progress']);
    expect(view(page).get('sort')).toContain('updated');
  });

  for (const width of [820, 1024]) {
    test(`at ${width} "Show all in the list" closes the open item: the List has no room beside its drawer`, async ({ page, lif, app }) => {
      await page.setViewportSize({ width, height: 900 });
      const id = await lif.create('demo-alpha', { status: 'in-progress' });
      await app.goto(`/items?view=board&item=${id}`);
      await expect(app.items.drawer()).toBeVisible();
      await (await columnEntry(page, 'in-progress', 'Show all in the list')).click();
      await expect.poll(() => view(page).get('view')).toBeNull();
      expect(view(page).get('item')).toBeNull();
      await expect(app.items.drawer()).toHaveCount(0);
      // Back returns to the Board with the item open.
      await page.goBack();
      await expect.poll(() => view(page).get('item')).not.toBeNull();
    });
  }
});

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('criteria 2, 4 and 5: the strip starts where work is under way, follows the filter, and ⌄ behind it moves and hides', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta', { status: 'in-progress' });
    await app.goto('/items?view=board');
    await expect(strip(page)).toHaveText(FLOW.map((status) => new RegExp(`^${status} `)));
    await expect(strip(page).filter({ hasText: /^in-progress/ })).toHaveAttribute('aria-pressed', 'true');
    await (await columnEntry(page, 'in-progress', 'Move left')).tap();
    await expect(strip(page).nth(1)).toHaveText('in-progress 1');
    await expect(columnHead(page, 'in-progress')).toBeFocused();
    await (await columnEntry(page, 'in-progress', 'Hide column')).tap();
    await expect(strip(page)).toHaveCount(6);
    await expect(strip(page).filter({ hasText: /^todo/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(columnHead(page, 'todo')).toBeFocused();
    // The button that says how many columns show brings one back, and leaves only with its menu.
    const count = page.locator('button', { hasText: '6 of 7' });
    await expect(count).toHaveAccessibleName('6 of 7 columns');
    await count.tap();
    await page.getByRole('menuitemcheckbox', { name: 'in-progress' }).tap();
    await expect(page.locator('button', { hasText: '7 of 7' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('button', { hasText: 'of 7' })).toHaveCount(0);
    await expect(strip(page)).toHaveCount(7);
    await app.goto('/items?view=board&f.status=todo&f.status=draft');
    await expect(strip(page)).toHaveText([/^draft/, /^todo/]);
  });
});
