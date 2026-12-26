import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { closeColumns, openColumns } from './pages';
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
    // A phone starts with Status and Title only; Columns shows the rest (see the phone test below).
    const phone = testInfo.project.name === 'phone';
    for (const column of phone ? ['Status', 'Title'] : ['Status', 'Type', 'Priority', 'ID', 'Title'])
      await expect(table.getByRole('columnheader', { name: new RegExp(column) })).toBeVisible();

    const configured = (await lif.graphql<{ statuses: { name: string }[] }>('{ statuses { name } }')).statuses.map((s) => s.name);
    await expect.poll(() => sectionNames(page).then((n) => Promise.all(n))).toEqual([...configured, 'limbo']);
    await expect(table.getByRole('row', { name: /Fresh task/ })).toBeVisible();
    await expect(table.getByRole('row', { name: /Stray/ })).toBeVisible();
    await expect(page.getByTestId('section').last()).toHaveAttribute('data-count', '1');
  });

  test('the glyph of a status takes the colour of the tone from the API', async ({ page, lif }) => {
    await lif.create('Doing', { status: 'in-progress', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    const configured = (await lif.graphql<{ statuses: { name: string; color: string }[] }>('{ statuses { name color } }')).statuses;
    const peach = configured.find((s) => s.name === 'in-progress')!.color;
    expect(peach).toBe('peach');
    const glyph = page.getByRole('row', { name: /Doing/ }).getByTestId('status');
    await expect(glyph).toHaveAttribute('data-color', 'peach');
    // Latte peach (light theme), darkened on a light surface to keep 3:1 (src/lib/tone.ts).
    await expect(glyph).toHaveCSS('color', 'color(srgb 0.796863 0.313726 0.0345098)');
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

  test('the head shows the sort, and Then sort by adds to it, also to a key that is no column', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone shows two columns');
    await lif.create('Sorted item', { priority: 'high' });
    await page.goto(`${lif.baseURL}/items`);
    const head = (name: string) => page.getByRole('columnheader', { name: new RegExp(`^${name}`) });
    const menu = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, column menu`) });
    const sort = () => new URL(page.url()).searchParams.getAll('sort');

    await menu('Title').click();
    await page.getByRole('menuitemradio', { name: 'Descending' }).click();
    await page.keyboard.press('Escape');
    await expect(head('Title')).toHaveAttribute('aria-sort', 'descending');
    await expect(menu('Title')).toHaveAccessibleName('Title, column menu, sorted descending');

    await menu('Priority').click();
    await page.getByRole('menuitem', { name: 'Then sort by this column' }).click();
    await expect.poll(sort).toEqual(['-title', 'priority']);
    await expect(menu('Priority')).toHaveAccessibleName('Priority, column menu, sorted ascending, key 2');
    await expect(head('Title')).toHaveAttribute('aria-sort', 'descending');

    await page.goto(`${lif.baseURL}/items?sort=updated`);
    await expect(page.getByRole('row', { name: /Sorted item/ })).toBeVisible();
    await menu('Title').click();
    await page.getByRole('menuitem', { name: 'Then sort by this column' }).click();
    await expect.poll(sort).toEqual(['updated', 'title']);
  });

  test('a phone shows status and title without sideways scroll; Columns shows the rest and the table then scrolls inside itself', async ({ page, lif }, testInfo) => {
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

    await openColumns(page);
    for (const column of ['Type', 'Priority', 'ID']) await page.getByRole('menuitemcheckbox', { name: column }).click();
    await closeColumns(page);
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeVisible();
    const wide = await sideways();
    expect(wide.scroll).toBeGreaterThan(wide.client);
    const widths = await pageWidths();
    expect(widths.page).toBeLessThanOrEqual(widths.window);
    // The choice is in the URL, so it holds on a reload.
    await page.reload();
    await expect(page.getByRole('columnheader', { name: 'Priority' })).toBeVisible();
  });

  test('beside a drawer and a spine at 1110 px the status and the row menu stay inside the list', async ({ page, lif, app }) => {
    const blocker = await lif.create('Comes first');
    const long = await lif.create('A rather long title that has to give its room to the columns', { status: 'in-progress', blockedBy: blocker });
    await page.setViewportSize({ width: 1110, height: 768 });
    await app.goto('/items');
    const title = /A rather long title/;
    const status = app.items.domRow('A rather long').getByRole('img', { name: 'in-progress' });
    // With the room for it the status has its name.
    await expect(app.items.domRow('A rather long')).toContainText('in-progress');
    // Two steps are a spine and a sheet: the list keeps under 22 rem, where the status has room for its glyph alone.
    await app.goto(`/items?item=${blocker}&item=${long}`);
    await expect(app.items.drawerTitle('A rather long title that has to give its room to the columns')).toBeVisible();
    await expect(status).toBeVisible();
    await expect(app.items.domRow('A rather long').locator('[data-slot=status-name]')).toHaveCount(0);
    await expect.poll(() => scroller(page).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
    const room = (await scroller(page).boundingBox())!;
    for (const part of [status, app.items.rowMenu('A rather long')]) {
      const box = (await part.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(room.x + room.width);
    }
    // The status column is as wide as its glyph, its head shows a glyph and keeps the name; the title has the room.
    const head = (name: RegExp) => page.getByRole('columnheader').filter({ has: page.getByRole('button', { name }) });
    const sorter = page.getByRole('button', { name: /^Status, column menu/ });
    await expect(sorter).toHaveText('');
    await expect(sorter).toHaveAttribute('title', 'Status');
    const widthOf = async (name: RegExp) => Math.round((await head(name).boundingBox())!.width);
    expect(await widthOf(/^Status, column menu/)).toBe(40);
    expect(await widthOf(/^Title, column menu/)).toBeGreaterThanOrEqual(140);
    // The Blocked mark stands before the title, and the row keeps its height.
    const blocked = app.items.domRow('A rather long');
    await expect(blocked.getByRole('img', { name: 'Blocked' })).toBeVisible();
    if (await page.evaluate(() => !matchMedia('(pointer: coarse)').matches)) expect(Math.round((await blocked.boundingBox())!.height)).toBe(38);
    // The menu of the head sorts, by keyboard; the arrow of the sort takes the place of the glyph and the column stays as wide.
    await sorter.press('Enter');
    await page.getByRole('menuitemradio', { name: 'Ascending' }).click();
    await expect(page).toHaveURL(/sort=status/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await widthOf(/^Status, column menu/)).toBe(40);
    const menu = app.items.rowMenu('A rather long');
    // On touch the menu takes a press anywhere in 44 by 44 px of its row.
    if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
      const hit = await menu.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2 - 2;
        return [[-21, 1], [21, 1], [-21, 43], [21, 43]].every(([dx, dy]) => el.contains(document.elementFromPoint(x + dx!, box.y + dy!)));
      });
      expect(hit).toBe(true);
    }
    await menu.click();
    await expect(app.items.menuEntry('Edit')).toBeVisible();
    await app.items.closeMenu();

    // With a row checked, every control of the bulk bar stays inside it: none wraps over the column header.
    await app.bulk.box('A rather long title that has to give its room to the columns').check();
    await expect(app.bulk.more()).toBeVisible();
    const bar = (await app.bulk.bar().boundingBox())!;
    for (const control of [app.bulk.clear(), app.bulk.more()]) {
      const box = (await control.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
      expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width);
    }

    // A narrower tablet: the drawer is the sheet over the list, which has no sideways scroll behind it or after it.
    await app.bulk.clear().click();
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.getByRole('complementary', { name: 'Item' })).toHaveCount(0);
    await app.items.closeButton().click();
    await app.items.closeButton().click();
    await expect.poll(() => scroller(page).evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0);
  });

  test('a status section is a fold button: the items go, the count stays, keys h and l', async ({ page, lif }) => {
    await lif.create('Fold alpha', { status: 'todo', type: 'task' });
    await lif.create('Fold beta', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    const head = page.locator('[data-testid=section][data-status=todo]');
    const button = head.getByRole('button');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('row', { name: /Fold alpha/ })).toBeVisible();

    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(head).toHaveAttribute('data-count', '2');
    await expect(button).toContainText('2');
    await expect(page.getByRole('row', { name: /Fold alpha/ })).toHaveCount(0);

    // The row takes the keys: l unfolds, j folds again, as the arrows.
    await head.locator('xpath=ancestor::tr').focus();
    await page.keyboard.press('l');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('row', { name: /Fold beta/ })).toBeVisible();
    await page.keyboard.press('j');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});

// A configured prefix need not end in a hyphen: the end of the ID is then its last six characters.
for (const prefix of ['harbor-ledger-', 'harbor-ledgerproject']) {
  test.describe(`long IDs, prefix ${prefix}`, () => {
    test.use({ lifConfigExtra: `lif:\n  path: .lif\n  prefix: ${prefix}\n  id_length: 4\n  default_status: todo\n  default_type: task\n` });

    test('an ID wider than its column loses the end of its prefix, never the part after it; the whole ID stays for copy, find and screen readers', async ({ page, lif }, testInfo) => {
      test.skip(testInfo.project.name === 'phone', 'the phone list hides the ID column');
      await page.setViewportSize({ width: 1440, height: 900 });
      const line = await lif.create('Long Line', { type: 'milestone', status: 'in-progress' });
      const id = await lif.create('Long task', { type: 'task', status: 'todo', parent: line });
      expect(id.startsWith(prefix)).toBe(true);
      const kept = id.slice(prefix.endsWith('-') ? prefix.length - 1 : -6);

      for (const view of ['', '?view=roadmap']) {
        await page.goto(`${lif.baseURL}/items${view}`);
        const row = page.getByRole('row', { name: /Long task/ });
        const cell = row.getByRole('gridcell').filter({ hasText: id });
        await expect(cell).toHaveAccessibleName(id);
        await expect(cell.locator('.sr-only')).toHaveText(id);
        const cut = await cell.evaluate((el) => {
          const head = el.querySelector<HTMLElement>('[aria-hidden] > span')!;
          const tail = head.nextSibling!;
          const last = document.createRange();
          last.selectNodeContents(tail);
          getSelection()!.selectAllChildren(el);
          const copied = getSelection()!.toString();
          getSelection()!.removeAllRanges();
          // The blank after the ellipsis: the room of the head less the characters that fit it and the ellipsis.
          const probe = head.cloneNode() as HTMLElement;
          probe.style.maxWidth = 'none';
          probe.className = '';
          head.parentElement!.append(probe);
          const width = (text: string) => ((probe.textContent = text), probe.getBoundingClientRect().width);
          const [ch, dots] = [width('0'.repeat(10)) / 10, width('\u2026')];
          probe.remove();
          const room = head.getBoundingClientRect().width;
          const blank = room - Math.floor((room - dots + 0.1) / ch) * ch - dots;
          return { copied, blank, headCut: head.scrollWidth > head.clientWidth, tail: tail.textContent, past: last.getBoundingClientRect().right - el.getBoundingClientRect().right };
        });
        expect(cut.headCut, view).toBe(true);
        expect(cut.tail).toBe(kept);
        expect(cut.past, view).toBeLessThanOrEqual(0.5);
        expect(cut.blank, view).toBeLessThan(1.5);
        expect(cut.copied, view).toBe(id);
        expect(await page.evaluate((text) => (window as unknown as { find: (t: string) => boolean }).find(text), id), view).toBe(true);
      }
    });
  });
}

test.describe('narrow titles', () => {
  test('in a list up to 412 px wide the title has at least 60 % of the row', async ({ page, lif }) => {
    await lif.create('A title that is long enough to be cut by any column beside it in a narrow list', { status: 'todo', type: 'task' });
    for (const width of [360, 412, 440]) {
      await page.setViewportSize({ width, height: 915 });
      await page.goto(`${lif.baseURL}/items`);
      const row = page.getByRole('row', { name: /A title that is long/ });
      const share = async () => {
        const cell = (await row.getByRole('gridcell').filter({ has: page.getByTestId('title') }).boundingBox())!;
        const whole = (await row.boundingBox())!;
        return whole.width <= 412 ? cell.width / whole.width : 1;
      };
      await expect.poll(share, { message: `title share at ${width}` }).toBeGreaterThanOrEqual(0.6);
    }
  });
});
