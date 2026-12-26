import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './app';
import type { App } from './pages';

// The Problems page (beans-z2yl): the findings of `lif check`, the count beside the navigation entry, live refresh and the fixes
// the browser can do. Broken states are written to the files, as another program would.

type Lif = { lifPath: string; graphql: <T>(query: string) => Promise<T>; waitCount: (count: number) => Promise<void> };

const file = (lif: Lif, id: string) => join(lif.lifPath, `${id}--x.md`);
function put(lif: Lif, id: string, fields: Record<string, string> = {}) {
  const front = { title: id, status: 'todo', type: 'task', updated_at: '2026-01-01T00:00:00Z', ...fields };
  writeFileSync(file(lif, id), `---\n# ${id}\n${Object.entries(front).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n`);
}
const read = (lif: Lif, id: string) => readFileSync(file(lif, id), 'utf-8');
/** Three items where the third waits for the first also through the second: one link that is not needed. */
function chain(lif: Lif, tail = '') {
  put(lif, `demo-a${tail}`, { title: `Build${tail}` });
  put(lif, `demo-b${tail}`, { title: `Test${tail}`, blocked_by: `[demo-a${tail}]` });
  put(lif, `demo-c${tail}`, { title: `Deploy${tail}`, blocked_by: `[demo-a${tail}, demo-b${tail}]` });
}
const row = (page: Page, text: string | RegExp) => page.locator('[data-problem]').filter({ hasText: text });
const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
/** The nav link of the page, by its name with or without the count. */
const link = (page: Page) => page.getByRole('navigation').getByRole('link', { name: /^Problems/ });
/** The names of the writes the page sends. */
function writes(page: Page) {
  const sent: string[] = [];
  page.on('request', (request) => {
    const query = request.method() === 'POST' ? String((request.postDataJSON() as { query?: string } | null)?.query ?? '') : '';
    if (query.startsWith('mutation')) sent.push(/mutation (\w+)/.exec(query)![1]!);
  });
  return sent;
}
const open = async (app: App) => {
  await app.goto('/problems');
  await expect(app.page.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();
};

const PREFIX = 'lif:\n  path: .lif\n  prefix: demo-\n  id_length: 4\n  default_status: todo\n  default_type: task\n';

// The files of the specs carry `demo-` IDs: another prefix in the configuration would be a finding of its own.
test.use({ lifConfigExtra: PREFIX });

test.describe('problems page', () => {
  test('the navigation lists Problems between Archive and Trash, with the findings counted and nothing at 0', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Login' });
    await lif.waitCount(1);
    await app.goto('/items');
    await expect.poll(async () => (await app.shell.navLinkNames()).map((name) => name.trim())).toEqual(['Start', 'Items', 'Archive', 'Problems', 'Trash']);
    await expect(link(page)).toHaveAccessibleName('Problems');
    put(lif, 'demo-b', { title: 'Rate limit', blocked_by: '[demo-x9]', blocking: '[demo-x8]' });
    await expect(link(page)).toHaveAccessibleName('Problems, 2 errors');
    await expect(link(page).locator('[data-count-mark]')).toHaveAttribute('data-count-mark', '2');
    // On the bottom bar of a phone the mark stands inside the bar.
    const bar = page.getByTestId('bottom-navigation');
    if (await bar.isVisible()) expect((await link(page).locator('[data-count-mark]').boundingBox())!.y).toBeGreaterThanOrEqual((await bar.boundingBox())!.y);
  });

  test('the number counts errors and warnings, in the warning tone without an error, and agrees with the head', async ({ lif, app, page }) => {
    const mark = link(page).locator('[data-count-mark]');
    const head = page.getByRole('main');
    chain(lif);
    await lif.waitCount(3);
    await open(app);
    await expect(link(page)).toHaveAccessibleName('Problems, 1 warning');
    await expect(link(page)).toHaveAttribute('title', 'Problems, 1 warning');
    await expect(mark).toHaveAttribute('data-count-mark', '1');
    await expect(mark).toHaveClass(/text-status-warning/);
    await expect(head.getByText('No errors, 1 warning')).toBeVisible();
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await expect(link(page)).toHaveAccessibleName('Problems, 1 error, 1 warning');
    await expect(mark).toHaveAttribute('data-count-mark', '2');
    await expect(mark).toHaveClass(/text-status-danger/);
    await expect(head.getByText('1 error, 1 warning', { exact: true })).toBeVisible();
  });

  test('findings are grouped, errors first; a title opens the drawer and closing it returns there', async ({ lif, app, page }) => {
    chain(lif);
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await lif.waitCount(4);
    await open(app);
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(['Errors', 'Warnings']);
    await expect(row(page, 'demo-x9')).toContainText('“Rate limit” demo-t waits for demo-x9, which does not exist.');
    await expect(row(page, 'This also holds through')).toContainText('“Deploy” demo-c waits for “Build” demo-a. This also holds through “Test” demo-b.');
    const title = row(page, 'demo-x9').getByRole('link', { name: 'Rate limit' });
    await title.click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Rate limit' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(title).toBeFocused();
  });

  test('a finding that comes or goes in another program shows without reload, down to "No problems"', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Login' });
    await lif.waitCount(1);
    await open(app);
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    put(lif, 'demo-b', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await expect(row(page, 'demo-x9')).toBeVisible();
    await expect(link(page)).toHaveAccessibleName('Problems, 1 error');
    put(lif, 'demo-b', { title: 'Rate limit' });
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    await expect(link(page)).toHaveAccessibleName('Problems');
  });

  test('an unreadable file is named with its reason and offers no write; it goes once repaired', async ({ lif, app, page }) => {
    put(lif, 'demo-k', { title: 'Login' });
    await lif.waitCount(1);
    await open(app);
    const good = read(lif, 'demo-k');
    writeFileSync(file(lif, 'demo-k'), good.replace('status: todo', '<<<<<<< ours\nstatus: todo\n=======\nstatus: completed\n>>>>>>> theirs'));
    const entry = row(page, 'cannot be read');
    await expect(entry).toContainText('demo-k--x.md cannot be read: it holds Git conflict markers from line');
    await expect(entry).toContainText('The web UI shows the last known state of “Login”');
    await expect(entry.getByRole('button')).toHaveText(['Copy path']);
    writeFileSync(file(lif, 'demo-k'), good);
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
  });

  test('"Remove link" sends one write, changes only that link and says what went, without Undo', async ({ lif, app, page }) => {
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9, demo-a]' });
    put(lif, 'demo-a', { title: 'Build' });
    await lif.waitCount(2);
    // lif writes the file once, so that it stands in the form the server writes.
    await lif.graphql('mutation { updateItem(id: "demo-t", input: { priority: "high" }) { id } }');
    const sent = writes(page);
    await open(app);
    const before = read(lif, 'demo-t');
    await row(page, 'demo-x9').getByRole('button', { name: /^Remove link: “Rate limit”/ }).click();
    await expect(said(page, '“Rate limit” no longer waits for demo-x9.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    expect(sent).toEqual(['UpdateItem']);
    // Byte for byte the same, but for the link and the time of the change.
    const rest = (content: string) => content.replace(/^updated_at:.*\n/m, '').replace(/^ *- demo-x9\n/m, '');
    expect(before).toContain('demo-x9');
    expect(read(lif, 'demo-t')).not.toContain('demo-x9');
    expect(rest(read(lif, 'demo-t'))).toBe(rest(before));
  });

  test('a tag that is not allowed, and a parent on a type that takes none, are removed', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Login', tags: '["Foo Bar", web]' });
    put(lif, 'demo-m', { title: 'Release', type: 'milestone', parent: 'demo-x9' });
    await lif.waitCount(2);
    await open(app);
    await row(page, 'Foo Bar').getByRole('button', { name: /^Remove tag/ }).click();
    await expect(said(page, 'Removed the tag “Foo Bar” from “Login”.')).toBeVisible();
    await row(page, 'demo-x9').getByRole('button', { name: /^Remove parent/ }).click();
    await expect(said(page, 'Removed the parent of “Release”.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    expect(read(lif, 'demo-a')).toContain('web');
  });

  test('a loop is broken from its menu, and the focus goes on', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Build', blocked_by: '[demo-b]' });
    put(lif, 'demo-b', { title: 'Test', blocked_by: '[demo-a]' });
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await lif.waitCount(3);
    await open(app);
    await row(page, 'wait for each other').getByRole('button', { name: /^Remove a link/ }).click();
    await page.getByRole('menuitem', { name: '“Build” no longer waits for “Test”' }).click();
    await expect(row(page, 'wait for each other')).toHaveCount(0);
    await expect(said(page, '“Build” no longer waits for “Test”.')).toBeVisible();
    // The loop was the last row of its group: the page title takes the focus.
    await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeFocused();
  });

  test('long entries of a loop menu that wrap stand apart', async ({ lif, app, page }) => {
    const long = (word: string) => `${word} of the export that carries every field and every attachment of every item along`;
    put(lif, 'demo-a', { title: long('Writing'), blocked_by: '[demo-b]' });
    put(lif, 'demo-b', { title: long('Testing'), blocked_by: '[demo-a]' });
    await lif.waitCount(2);
    await open(app);
    await row(page, 'wait for each other').getByRole('button', { name: /^Remove a link/ }).click();
    const entries = page.getByRole('menuitem');
    await expect(entries).toHaveCount(2);
    // Between the last line of one entry and the first of the next there is more room than between two lines of one.
    const [first, second] = await entries.locator('span.grid').evaluateAll((texts) => texts.map((text) => text.getBoundingClientRect().toJSON() as DOMRect));
    expect(second!.top - first!.bottom).toBeGreaterThanOrEqual(8);
  });

  test('the next row takes the focus when the fixed one leaves', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Build', blocked_by: '[demo-x8]' });
    put(lif, 'demo-b', { title: 'Test', blocked_by: '[demo-x9]' });
    await lif.waitCount(2);
    await open(app);
    const buttons = page.getByRole('button', { name: /^Remove link/ });
    await expect(buttons).toHaveCount(2);
    await buttons.first().press('Enter');
    await expect(buttons).toHaveCount(1);
    await expect(buttons).toBeFocused();
  });

  test('a link that is not needed: one write, one Undo brings it back', async ({ lif, app, page }) => {
    chain(lif);
    await lif.waitCount(3);
    const sent = writes(page);
    await open(app);
    await row(page, 'This also holds').getByRole('button', { name: /^Remove link/ }).click();
    await expect(said(page, '“Deploy” no longer waits for “Build”.')).toBeVisible();
    expect(sent).toEqual(['UpdateItem']);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(said(page, '“Deploy” waits for “Build”.')).toBeVisible();
    await expect(row(page, 'This also holds')).toBeVisible();
    await expect(row(page, 'This also holds').getByRole('button', { name: /^Remove link/ })).toBeFocused();
    expect(read(lif, 'demo-c')).toContain('demo-a');
  });

  test('"Remove all" writes once, and one Undo brings back all of them', async ({ lif, app, page }) => {
    chain(lif, '1');
    chain(lif, '2');
    await lif.waitCount(6);
    const sent = writes(page);
    await open(app);
    await page.getByRole('button', { name: 'Remove all 2 links' }).click();
    await expect(said(page, 'Removed 2 links.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    expect(sent).toEqual(['UpdateItems']);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(said(page, 'Restored 2 links.')).toBeVisible();
    await expect(page.locator('[data-problem]')).toHaveCount(2);
    await expect(page.locator('[data-problem]').first().getByRole('button', { name: /^Remove link/ })).toBeFocused();
    expect(sent).toEqual(['UpdateItems', 'UpdateItems']);
  });

  test('an unreadable file takes its item out of "Remove all"', async ({ lif, app, page }) => {
    chain(lif, '1');
    chain(lif, '2');
    chain(lif, '3');
    await lif.waitCount(9);
    await open(app);
    await expect(page.getByRole('button', { name: 'Remove all 3 links' })).toBeVisible();
    writeFileSync(file(lif, 'demo-c2'), read(lif, 'demo-c2').replace('status: todo', '<<<<<<< ours\nstatus: todo\n=======\nstatus: completed\n>>>>>>> theirs'));
    await expect(page.getByRole('button', { name: 'Remove all 2 links' })).toBeVisible();
    const blocked = row(page, 'demo-c2').filter({ hasText: 'This also holds' });
    await expect(blocked.getByRole('button', { name: /^Remove link/ })).toBeDisabled();
    await expect(blocked).toContainText('cannot be read. Resolve it first, see Files.');
  });

  test.describe('with a required field', () => {
    test.use({ lifConfigExtra: `${PREFIX}  require_fields_on:\n    completed: [summary]\n` });

    test('"Edit" of an archived item is off and says why', async ({ lif, app, page }) => {
    put(lif, 'demo-d', { title: 'Old export', status: 'completed' });
    await lif.waitCount(1);
    await lif.graphql('mutation { archiveItem(id: "demo-d") }');
    await open(app);
    await expect(row(page, 'summary').getByRole('button', { name: /^Edit/ })).toBeDisabled();
    await expect(row(page, 'summary')).toContainText('“Old export” demo-d is completed, but “summary” is missing. Add the key in Edit.');
    await expect(row(page, 'summary').getByRole('link', { name: 'Old export' })).toBeVisible();
    await expect(row(page, 'summary')).toContainText('is archived. Unarchive it to change it.');
  });
  });

  test('the focus stays on the page after "Remove all" and after a refused fix', async ({ lif, app, page }) => {
    chain(lif, '1');
    chain(lif, '2');
    await lif.waitCount(6);
    let refuse = true;
    await page.route('**/api/graphql', async (route) => {
      if (refuse && route.request().postData()?.includes('mutation UpdateItem(')) {
        refuse = false;
        put(lif, 'demo-c1', { title: 'Deploy1', priority: 'high', blocked_by: '[demo-a1, demo-b1]' });
      }
      await route.continue();
    });
    await open(app);
    const single = row(page, 'Deploy1').getByRole('button', { name: /^Remove link/ });
    await single.press('Enter');
    await expect(said(page, 'changed on disk')).toBeVisible();
    await expect(single).toBeEnabled();
    await expect(single).toBeFocused();
    await page.getByRole('button', { name: 'Remove all 2 links' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeFocused();
  });

  test('a long unbroken title or missing ID does not widen the page', async ({ lif, app, page }) => {
    const long = `demo-${'y'.repeat(90)}`;
    put(lif, long, { title: 'Ratelimit'.repeat(12), blocked_by: `[demo-${'x'.repeat(90)}]` });
    await lif.waitCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await open(app);
    await expect(row(page, 'does not exist')).toBeVisible();
    expect(await page.evaluate(() => Math.max(...[document.documentElement, ...document.querySelectorAll('main, [data-problems]')].map((el) => el.scrollWidth - el.clientWidth)))).toBeLessThanOrEqual(0);
  });

  test('rows checked on Items are not checked on Problems', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone has no boxes');
    put(lif, 'demo-a', { title: 'Build' });
    await lif.waitCount(1);
    await app.goto('/items');
    await page.getByRole('row', { name: /Build/ }).getByRole('checkbox').check();
    await expect(said(page, '1 selected')).toBeAttached();
    await link(page).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();
    await expect(said(page, '1 selected')).toHaveCount(0);
  });

  test('after Undo the restored row is on screen with the focus, however far down it stood', async ({ lif, app, page }) => {
    for (let n = 1; n <= 9; n++) put(lif, `demo-t${n}`, { title: `Waiting ${n}`, blocked_by: '[demo-x9]' });
    chain(lif);
    await lif.waitCount(12);
    await page.setViewportSize({ width: 800, height: 400 });
    await open(app);
    const button = row(page, 'This also holds').getByRole('button', { name: /^Remove link/ });
    await button.press('Enter');
    await expect(button).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport();
  });

  test.describe('the palette steps', () => {
    const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
    const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });

    test('"Move to parent…" for a missing parent and for a wrong one, without Undo', async ({ lif, app, page }) => {
      put(lif, 'demo-e', { title: 'Epic', type: 'epic' });
      put(lif, 'demo-t', { title: 'Rate limit', parent: 'demo-x9' });
      put(lif, 'demo-u', { title: 'Login' });
      put(lif, 'demo-v', { title: 'Poster', parent: 'demo-u' });
      await lif.waitCount(4);
      await open(app);
      const missing = row(page, 'demo-x9').getByRole('button', { name: /^Move to parent…/ });
      await missing.press('Enter');
      await option(page, /^Epic/).click();
      await expect(said(page, 'Moved')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
      await expect(missing).toHaveCount(0);
      expect(read(lif, 'demo-t')).toContain('parent: demo-e');
      // The focus goes on to the row that is left.
      const wrong = row(page, 'cannot stand under').getByRole('button', { name: /^Move to parent…/ });
      await expect(wrong).toBeFocused();
      await wrong.press('Enter');
      await page.keyboard.press('Escape');
      await expect(wrong).toBeFocused();
    });

    test('"Set status…" and "Set priority…" open the palette at that step', async ({ lif, app, page }) => {
      put(lif, 'demo-a', { title: 'One', status: 'nowhere' });
      put(lif, 'demo-b', { title: 'Two', priority: 'urgent-ish' });
      await lif.waitCount(2);
      await open(app);
      await row(page, 'nowhere').getByRole('button', { name: /^Set status…/ }).click();
      await option(page, /^todo/).click();
      await expect(row(page, 'nowhere')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
      await row(page, 'urgent-ish').getByRole('button', { name: /^Set priority…/ }).click();
      await option(page, /^normal/).click();
      await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
    });

    test('the other row of the item is free again once the list has the move', async ({ lif, app, page }) => {
      put(lif, 'demo-e', { title: 'Epic', type: 'epic' });
      put(lif, 'demo-t', { title: 'Rate limit', parent: 'demo-x9', blocked_by: '[demo-x8]' });
      await lif.waitCount(2);
      // The list learns of the write after the report: the order in which the held state has to redraw on its own.
      await page.routeWebSocket(/graphql/, (socket) => {
        const server = socket.connectToServer();
        server.onMessage((message) => {
          const late = String(message).includes('"itemChanged"') && !String(message).includes('INITIAL_SNAPSHOT');
          if (late) setTimeout(() => socket.send(message), 800);
          else socket.send(message);
        });
      });
      await open(app);
      await row(page, 'demo-x9').getByRole('button', { name: /^Move to parent…/ }).press('Enter');
      await option(page, /^Epic/).click();
      await expect(row(page, 'demo-x9')).toHaveCount(0);
      await expect(row(page, 'demo-x8').getByRole('button', { name: /^Remove link/ })).toBeEnabled();
    });

    test('the focus moves on when the row goes while the palette is open', async ({ lif, app, page }) => {
      put(lif, 'demo-t', { title: 'Rate limit', parent: 'demo-x9' });
      await lif.waitCount(1);
      await open(app);
      await row(page, 'demo-x9').getByRole('button', { name: /^Move to parent…/ }).press('Enter');
      await expect(palette(page)).toBeVisible();
      put(lif, 'demo-t', { title: 'Rate limit' });
      await expect(page.locator('[data-problem]')).toHaveCount(0);
      // Longer than the closing of a dialog takes.
      await page.waitForTimeout(1500);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeFocused();
    });

    test('"Set status…" also offers Complete and Scrap', async ({ lif, app, page }) => {
      put(lif, 'demo-a', { title: 'One', status: 'donne' });
      await lif.waitCount(1);
      await open(app);
      await row(page, 'donne').getByRole('button', { name: /^Set status…/ }).click();
      await expect(option(page, /^Scrap/)).toBeVisible();
      await option(page, /^Complete/).click();
      const dialog = page.getByRole('dialog', { name: /^Complete/ });
      await dialog.getByRole('button', { name: /^Complete/ }).click();
      await expect(said(page, 'Completed “One”.')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'No problems' })).toBeVisible();
      expect(read(lif, 'demo-a')).toContain('status: completed');
    });

    test('a loop of parents is broken by "Move to another parent…"', async ({ lif, app, page }) => {
      put(lif, 'demo-a', { title: 'Alpha', type: 'epic', parent: 'demo-b' });
      put(lif, 'demo-b', { title: 'Beta', type: 'epic', parent: 'demo-a' });
      await lif.waitCount(2);
      await open(app);
      const loop = row(page, 'parents of each other');
      await loop.getByRole('button', { name: /^Change a parent/ }).click();
      await page.getByRole('menuitem', { name: 'Move “Alpha” to another parent…' }).click();
      await option(page, /^No parent/).click();
      await expect(loop).toHaveCount(0);
      expect(read(lif, 'demo-a')).not.toContain('parent:');
    });
  });

  test.describe('with types that ask for a parent', () => {
    test.use({ lifConfigExtra: `${PREFIX}types:\n  - name: task\n    parents: [epic]\n` });

    test('Undo of "Move to parent…" returns the focus to the restored row', async ({ lif, app, page }) => {
      put(lif, 'demo-e', { title: 'Epic', type: 'epic' });
      put(lif, 'demo-t', { title: 'Invoices' });
      await lif.waitCount(2);
      await open(app);
      const button = row(page, 'has no parent').getByRole('button', { name: /^Move to parent…/ });
      await button.press('Enter');
      await page.getByRole('option', { name: /^Epic/ }).click();
      await expect(button).toHaveCount(0);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(button).toBeFocused();
      // A short message keeps Dismiss beside it.
      const message = said(page, 'Restored “Invoices”.');
      const text = (await message.getByText('Restored “Invoices”.').boundingBox())!;
      const close = (await message.getByRole('button', { name: 'Dismiss' }).boundingBox())!;
      expect(close.y).toBeLessThan(text.y + text.height);
    });
  });

  test('Undo of an Archive from the drawer leaves the focus on the page', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the drawer covers the message on a phone');
    put(lif, 'demo-d', { title: 'Old export', status: 'completed', blocked_by: '[demo-x9]' });
    await lif.waitCount(1);
    await app.goto('/problems?item=demo-d');
    const drawer = page.getByRole('dialog');
    await drawer.getByRole('button', { name: /actions/i }).click();
    await page.getByRole('menuitem', { name: 'Archive' }).click();
    await page.getByRole('button', { name: 'Undo' }).press('Enter');
    await expect(said(page, 'Restored')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeFocused();
  });

  test('"Edit" and a search hit in the palette stay on the page', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the drawer covers the top bar on a phone');
    put(lif, 'demo-a', { title: 'Build' });
    put(lif, 'demo-b', { title: 'Publish' });
    await lif.waitCount(2);
    await app.goto('/problems?item=demo-a');
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Build' })).toBeVisible();
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    await page.keyboard.press('ControlOrMeta+k');
    await palette.getByRole('option', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toHaveValue('Build');
    expect(new URL(page.url()).pathname).toMatch(/\/problems$/);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.keyboard.press('ControlOrMeta+k');
    await palette.getByRole('combobox').fill('Publish');
    await palette.getByRole('option', { name: /^Publish/ }).first().click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Publish' })).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/\/problems$/);
  });

  test('a parent loop stops neither Start, the Roadmap nor this page', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Alpha', type: 'epic', parent: 'demo-b' });
    put(lif, 'demo-b', { title: 'Beta', type: 'epic', parent: 'demo-a' });
    await lif.waitCount(2);
    await app.goto('/start');
    await expect(page.getByRole('heading', { level: 1, name: 'Start' })).toBeVisible();
    await page.getByRole('navigation').getByRole('link', { name: /^Problems/ }).click();
    await expect(row(page, 'parents of each other')).toBeVisible();
    await app.goto('/items?view=roadmap');
    await expect(page.getByRole('treegrid')).toContainText('Unscheduled');
    await page.getByRole('navigation').getByRole('link', { name: /^Problems/ }).click();
    await expect(row(page, 'parents of each other')).toBeVisible();
  });

  test('a change on disk since the page read the item: nothing is written and the page says so', async ({ lif, app, page }) => {
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await lif.waitCount(1);
    await page.route('**/api/graphql', async (route) => {
      if (route.request().postData()?.includes('mutation UpdateItem')) put(lif, 'demo-t', { title: 'Rate limit', priority: 'high', blocked_by: '[demo-x9]' });
      await route.continue();
    });
    await open(app);
    await page.getByRole('button', { name: /^Remove link/ }).click();
    await expect(said(page, '“Rate limit” changed on disk. Try again.')).toBeVisible();
    expect(read(lif, 'demo-t')).toContain('demo-x9');
  });

  test('a finding of an archived item and of a lost server take no press', async ({ lif, app, page }) => {
    put(lif, 'demo-d', { title: 'Old export', status: 'completed', blocked_by: '[demo-x9]' });
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x8]' });
    await lif.waitCount(2);
    await lif.graphql('mutation { archiveItem(id: "demo-d") }');
    await open(app);
    const archived = row(page, 'demo-x9');
    await expect(archived.getByRole('button', { name: /^Remove link/ })).toBeDisabled();
    await expect(archived).toContainText('“Old export” is archived. Unarchive it to change it.');
    await lif.stopServer();
    await expect(page.getByRole('button', { name: /^Remove link/ }).nth(1)).toBeDisabled();
    await expect(page.getByText('No connection to lif-serve. Changes are paused until it answers.')).toBeVisible({ timeout: 15_000 });
    await expect(row(page, 'demo-x8')).toBeVisible();
  });

  test('"Copy text" puts the words of the server on the clipboard; "Check again" asks once', async ({ lif, app, page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    put(lif, 'demo-a', { title: 'One', status: 'nowhere' });
    put(lif, 'demo-b', { title: 'Two' });
    writeFileSync(join(lif.lifPath, 'demo-b--again.md'), read(lif, 'demo-b'));
    await lif.waitCount(2);
    await open(app);
    const duplicate = row(page, /demo-b--again\.md/);
    await duplicate.getByRole('button', { name: /^Copy text: .*demo-b/ }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('demo-b--again.md');
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled();
  });

  test('after a successful "Try again" the focus is on the first row', async ({ lif, app, page }) => {
    put(lif, 'demo-t', { title: 'Rate limit', blocked_by: '[demo-x9]' });
    await lif.waitCount(1);
    let fail = true;
    // A query may go as a GET, its document in the address.
    await page.route('**/api/graphql**', async (route) => {
      if (fail && `${decodeURIComponent(route.request().url())}${route.request().postData() ?? ''}`.includes('Integrity')) {
        fail = false;
        await route.fulfill({ json: { errors: [{ message: 'busy' }] } });
      } else await route.continue();
    });
    await open(app);
    await expect(row(page, 'demo-x9')).toBeVisible();
    await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(row(page, 'demo-x9').getByRole('link').or(row(page, 'demo-x9').getByRole('button')).and(page.locator(':focus'))).toHaveCount(1);
  });

  test('the end of the report feed leaves the app live', async ({ lif, app, page }) => {
    put(lif, 'demo-a', { title: 'Login' });
    await lif.waitCount(1);
    let cut = false;
    await page.routeWebSocket(/graphql/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const frame = JSON.parse(String(message)) as { id?: string; type: string; payload?: { query?: string } };
        // The server answers this one subscription with an error, again and again.
        if (frame.type === 'subscribe' && frame.payload?.query?.includes('integrityChanged')) {
          cut = true;
          socket.send(JSON.stringify({ id: frame.id, type: 'error', payload: [{ message: 'no' }] }));
        } else server.send(message);
      });
    });
    await app.goto('/problems');
    await expect.poll(() => cut).toBe(true);
    await expect(app.connection.root()).toHaveAttribute('data-state', 'live');
    await page.goto(app.url('/items'));
    await expect(page.getByRole('button', { name: 'New item' })).toBeEnabled();
  });

  test('300 findings show ten and offer a hundred more', async ({ lif, app, page }) => {
    for (let n = 0; n < 300; n++) put(lif, `demo-f${n}`, { blocked_by: '[demo-x9]' });
    await lif.waitCount(300);
    await open(app);
    await expect(link(page)).toHaveAccessibleName('Problems, 300 errors');
    await expect(link(page).locator('[data-count-mark]')).toHaveAttribute('data-count-mark', '99+');
    await expect(page.locator('[data-problem]')).toHaveCount(10);
    // "99+" stands whole on a phone tab and inside the closed sidebar.
    const bar = page.getByTestId('bottom-navigation');
    if (await bar.isVisible()) {
      const tab = (await link(page).boundingBox())!;
      const mark = (await link(page).locator('[data-count-mark]').boundingBox())!;
      expect(mark.x + mark.width).toBeLessThanOrEqual(tab.x + tab.width);
      expect(mark.y).toBeGreaterThanOrEqual(tab.y);
    }
    const collapse = page.getByRole('button', { name: 'Collapse navigation' });
    if (await collapse.isVisible()) {
      await collapse.click();
      await expect(page.getByTestId('sidebar')).toHaveCSS('width', '56px');
      const rail = (await page.getByTestId('sidebar').boundingBox())!;
      const mark = (await link(page).locator('[data-count-mark]').boundingBox())!;
      expect(mark.x + mark.width).toBeLessThanOrEqual(rail.x + rail.width - 1);
    }
    await page.getByRole('button', { name: /^Show 100 more/ }).press('Enter');
    await expect(page.locator('[data-problem]')).toHaveCount(110);
    await expect(page.getByRole('button', { name: /^Show 100 more/ })).toBeFocused();
    await page.getByRole('button', { name: /^Show 100 more/ }).press('Enter');
    await page.getByRole('button', { name: /^Show all 300/ }).press('Enter');
    await expect(page.locator('[data-problem]')).toHaveCount(300);
    await expect(page.locator('[data-problem]').nth(210).getByRole('link').first()).toBeFocused();
    const again = page.getByRole('button', { name: 'Check again' });
    await again.press('Enter');
    await expect(again).not.toHaveAttribute('aria-disabled');
    await expect(again).toBeFocused();
  });
});

test('under a finger the "Copy" button of a finding is 44 px high', async ({ lif, app, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'a finger is the phone');
  chain(lif);
  put(lif, 'demo-k', { title: 'Login' });
  await lif.waitCount(4);
  writeFileSync(file(lif, 'demo-k'), '---\ntitle: [\n---\n');
  await app.goto('/problems');
  const copy = page.getByRole('button', { name: /^Copy path/ });
  await expect.poll(async () => (await copy.boundingBox())?.height).toBeGreaterThanOrEqual(44);
});
