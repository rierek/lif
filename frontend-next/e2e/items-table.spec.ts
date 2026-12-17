import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { instrument, mark } from './perf';

const sections = (page: Page) => page.getByTestId('section');
const sectionNames = async (page: Page) => (await sections(page).all()).map((s) => s.getAttribute('data-status'));
const scroller = (page: Page) => page.getByRole('grid', { name: 'Items' }).locator('xpath=..');
const longTasks = (page: Page) => page.evaluate(() => (window as unknown as { __longtasks: number[] }).__longtasks);

// The desk and phone projects of playwright.config.ts run every test at their width.
test.describe('items table', () => {
  test('columns, sections of every configured status and an extra one for an unknown status', async ({ page, lif }, testInfo) => {
    await lif.create('Fresh task', { status: 'todo', type: 'task', priority: 'high' });
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    writeFileSync(
      join(lif.lifPath, 'zzz1--stray.md'),
      `---\n# zzz1\ntitle: Stray\nstatus: limbo\ntype: task\ncreated_at: ${now}\nupdated_at: ${now}\n---\n\nbody\n`
    );
    await lif.waitServed('zzz1', 'Stray');
    await page.goto(`${lif.baseURL}/items`);

    const table = page.getByRole('grid', { name: 'Items' });
    // A phone starts with Title only; Columns shows the rest (see the phone test below). The section headings carry the status, so no Status column.
    const phone = testInfo.project.name === 'phone';
    for (const column of phone ? ['Title'] : ['Type', 'Priority', 'ID', 'Title'])
      await expect(table.getByRole('columnheader', { name: new RegExp(column) })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /Status/ })).toHaveCount(0);

    const configured = (await lif.graphql<{ statuses: { name: string }[] }>('{ statuses { name } }')).statuses.map((s) => s.name);
    await expect.poll(() => sectionNames(page).then((n) => Promise.all(n))).toEqual([...configured, 'limbo']);
    await expect(table.getByRole('row', { name: /Fresh task/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Stray/ })).toBeVisible();
    await expect(page.getByTestId('section').last()).toHaveAttribute('data-count', '1');
  });

  test('the default priority leaves its cell empty, another one keeps dot and word', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the phone list hides the Priority column');
    await lif.create('Plain one', { status: 'todo', type: 'task' });
    await lif.create('Urgent one', { status: 'todo', type: 'task', priority: 'high' });
    await page.goto(`${lif.baseURL}/items`);
    const table = page.getByRole('grid', { name: 'Items' });
    await expect(table.getByRole('row', { name: /Urgent one/ }).getByTestId('priority')).toHaveText('high');
    await expect(table.getByRole('row', { name: /Plain one/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Plain one/ }).getByTestId('priority')).toHaveCount(0);
  });

  test('the dot of a status takes the colour of the tone from the API', async ({ page, lif }) => {
    await lif.create('Doing', { status: 'in-progress', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    const configured = (await lif.graphql<{ statuses: { name: string; color: string }[] }>('{ statuses { name color } }')).statuses;
    const peach = configured.find((s) => s.name === 'in-progress')!.color;
    expect(peach).toBe('peach');
    const dot = page.locator('[data-testid=section][data-status=in-progress]').getByTestId('status').locator('span');
    // Latte peach (light theme) is #fe640b.
    await expect(dot).toHaveCSS('background-color', 'rgb(254, 100, 11)');
  });

  test('a sort from a column header lists the items flat', async ({ page, lif }) => {
    await lif.create('Sort me', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(sections(page).first()).toBeVisible();
    await page.getByRole('button', { name: /^Title, column menu/ }).click();
    await page.getByRole('menuitemradio', { name: 'Ascending' }).click();
    await expect(sections(page)).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Sort me/ })).toBeVisible();
  });

  test('Tab into the table, an arrow key and Enter open the item in the drawer', async ({ page, lif }) => {
    await lif.create('Open by keyboard', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Open by keyboard/ })).toBeVisible();
    const inBody = () => page.evaluate(() => !!document.activeElement?.matches('tbody tr'));
    for (let n = 0; n < 40 && !(await inBody()); n++) await page.keyboard.press('Tab');
    expect(await inBody()).toBe(true);
    // The sections of the other statuses come first: arrow down to the row.
    const onRow = () => page.evaluate(() => !!document.activeElement?.textContent?.includes('Open by keyboard'));
    for (let n = 0; n < 10 && !(await onRow()); n++) await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('row', { name: /Open by keyboard/ })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog').getByText('Open by keyboard', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/items\?item=.+/);
  });

  test('6,000 items render at most 40 rows and scrolling causes no long task', { tag: '@timing' }, async ({ page, lif }) => {
    lif.writeItems(6000);
    await lif.waitCount(6000);
    await instrument(page);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Item 0\b/ })).toBeVisible();
    const body = page.locator('tbody tr');
    expect(await body.count()).toBeLessThanOrEqual(40);

    const box = (await scroller(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 95; i++) {
      await page.mouse.wheel(0, 2500);
      await page.waitForTimeout(30);
      expect(await body.count()).toBeLessThanOrEqual(40);
    }
    await expect(page.getByRole('row', { name: /Item 999\b/ }).first()).toBeVisible();
    expect(await longTasks(page)).toEqual([]);
  });

  test('2,100 items show their first row within 50 ms of the snapshot', { tag: '@timing' }, async ({ page, lif }, testInfo) => {
    lif.writeItems(2100);
    await lif.waitCount(2100);
    await instrument(page);
    await page.goto(`${lif.baseURL}/items`);
    await expect.poll(() => mark(page, 'lif:first-row'), { timeout: 20_000 }).not.toBeNull();
    const frame = (await mark(page, 'lif:snapshot-frame'))!;
    const row = (await mark(page, 'lif:first-row'))!;
    console.log(`snapshot 2100 (${testInfo.project.name}): frame->row ${(row - frame).toFixed(1)} ms`);
    expect(row - frame).toBeLessThanOrEqual(50);
  });

  test('a phone shows the title without sideways scroll; Columns shows the rest and the table then scrolls inside itself', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone width only');
    await lif.create('Phone item', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Phone item/ })).toBeVisible();
    const sideways = () => scroller(page).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    const pageWidths = () => page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: innerWidth }));
    const start = await sideways();
    expect(start.scroll).toBeLessThanOrEqual(start.client);
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeHidden();
    // The title is in view without a scroll.
    const title = (await page.getByRole('row', { name: /Phone item/ }).getByText('Phone item').boundingBox())!;
    expect(title.x + title.width).toBeLessThanOrEqual(page.viewportSize()!.width);

    await page.getByRole('button', { name: 'Columns' }).click();
    for (const column of ['Type', 'Priority', 'ID']) await page.getByRole('menuitemcheckbox', { name: column }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeVisible();
    const wide = await sideways();
    expect(wide.scroll).toBeGreaterThan(wide.client);
    const widths = await pageWidths();
    expect(widths.page).toBeLessThanOrEqual(widths.window);
    // The choice is in the URL, so it holds on a reload.
    await page.reload();
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeVisible();
  });

  test('the row menu button shows on the hovered row and on a row with focus, not at rest', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a touch screen always shows it');
    const parent = await lif.create('Menu parent', { status: 'todo', type: 'epic' });
    await lif.create('Menu child', { status: 'todo', type: 'task', parent });
    await page.goto(`${lif.baseURL}/items`);
    const row = page.getByRole('row', { name: /Menu parent/ });
    const button = row.getByRole('button', { name: /Row actions/ });
    await expect(row).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(button).toHaveCSS('opacity', '0');
    await row.hover();
    await expect(button).toHaveCSS('opacity', '1');
    await page.mouse.move(0, 0);
    await expect(button).toHaveCSS('opacity', '0');
    await row.focus();
    await expect(button).toHaveCSS('opacity', '1');
    await page.keyboard.press('Tab'); // the checkbox of the row comes first on the desk
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Scope to this item' })).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(button).toHaveCSS('opacity', '1'); // an open menu keeps its button
  });

  test('a phone row is one column: the title on up to two lines, a muted line of facts, 44 px to tap', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone width only');
    const long = 'A long title that cannot fit on one line of a phone and needs a second line to read in full, and then some more words that run over';
    const parent = await lif.create('Phone parent', { status: 'todo', type: 'epic', priority: 'high' });
    const child = await lif.create(long, { status: 'todo', type: 'task', parent });
    await page.goto(`${lif.baseURL}/items`);
    const row = page.getByRole('row', { name: /Phone parent/ });
    await expect(row).toBeVisible();
    // The facts of the hidden columns: ID and type; a priority other than the default follows.
    await expect(row.getByTestId('meta')).toHaveText(`${parent} · epic · high`);
    await expect(page.getByRole('row', { name: /A long title/ }).getByTestId('meta')).toHaveText(`${child} · task`);
    // At most two lines: the title is clamped, the row keeps its height.
    const title = (await page.getByRole('row', { name: /A long title/ }).getByTestId('title').boundingBox())!;
    expect(title.height).toBeGreaterThan(30);
    expect(title.height).toBeLessThanOrEqual(41);
    const box = (await row.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    const menu = (await row.getByRole('button', { name: /Row actions/ }).boundingBox())!;
    expect(menu.width).toBeGreaterThanOrEqual(44);
    expect(menu.height).toBeGreaterThanOrEqual(44);
    await expect(row.getByRole('button', { name: /Row actions/ })).toHaveCSS('opacity', '1'); // nothing hovers on a touch screen: the control stays
    // The meta line lives in the title cell only while the columns are hidden: showing ID takes it off the line.
    await page.getByRole('button', { name: 'Columns' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'ID' }).click();
    await page.keyboard.press('Escape');
    await expect(row.getByTestId('meta')).toHaveText('epic · high');
  });

  test('the Columns menu lists Status as taken while it shows in the headings, and on a phone under the title', async ({ page, lif }, testInfo) => {
    const phone = testInfo.project.name === 'phone';
    await lif.create('Phone status', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Phone status/ })).toBeVisible();
    const status = () => page.getByRole('menuitemcheckbox', { name: /^Status/ });
    await page.getByRole('button', { name: 'Columns' }).click();
    await expect(status()).toHaveAttribute('aria-checked', 'false');
    await expect(status()).toHaveAttribute('aria-disabled', 'true');
    await expect(status()).toContainText('Shown in the group headings');
    await page.keyboard.press('Escape');
    // Searched, the headings are gone: a desk shows the column, a phone the status in the line under the title.
    await page.getByRole('searchbox').fill('status');
    const row = page.getByRole('row', { name: /Phone status/ });
    await expect(row).toBeVisible();
    await page.getByRole('button', { name: 'Columns' }).click();
    if (phone) {
      await expect(page.getByRole('columnheader', { name: /Status/ })).toBeHidden();
      await expect(row.getByTestId('meta')).toContainText('todo');
      await expect(status()).toHaveAttribute('aria-disabled', 'true');
      await expect(status()).toContainText('Shown under the title');
    } else {
      await expect(page.getByRole('columnheader', { name: /Status/ })).toBeVisible();
      await expect(status()).toHaveAttribute('aria-checked', 'true');
      await expect(status()).not.toHaveAttribute('aria-disabled', 'true');
    }
  });
});
