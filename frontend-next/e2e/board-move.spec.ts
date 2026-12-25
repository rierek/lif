import type { CDPSession, Page } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './app';

// Moving a card on the Board (drag, keys, menu, touch) and taking finished cards to the archive.

const cardOf = (page: Page, title: string) => page.locator('[data-board-item]', { has: page.getByRole('button', { name: new RegExp(`^${title}, `) }) });
const title = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) });
// The columns of a new project, in order.
const COLUMNS = ['in-progress', 'todo', 'draft', 'completed', 'scrapped'] as const;
const cell = (page: Page, status: (typeof COLUMNS)[number], lane = 0) => page.getByTestId('board-cell').nth(lane * COLUMNS.length + COLUMNS.indexOf(status));
const said = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });
const banner = (page: Page) => page.getByTestId('board-banner');
const hand = (page: Page) => page.getByTestId('board-hand');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const drawer = (page: Page) => page.getByRole('dialog');

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];

const front = (lif: Lif, id: string) => readFileSync(join(lif.lifPath, readdirSync(lif.lifPath).find((file) => file.startsWith(`${id}--`))!), 'utf-8');
const statusOf = (lif: Lif, id: string) => /^status: (\S+)$/m.exec(front(lif, id))?.[1];
/** The file without the two lines a status change writes. */
const rest = (text: string) => text.replace(/^(status|updated_at): .*$/gm, '');

/** Presses on a card, moves past the 4 px that lift it, and goes to the middle of the top of `target`, without letting go. */
async function lift(page: Page, name: string, target: ReturnType<typeof cell>) {
  const from = (await cardOf(page, name).boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 55);
  await page.mouse.down();
  await page.mouse.move(from.x + 52, from.y + 55, { steps: 3 });
  const to = (await target.boundingBox())!;
  await page.mouse.move(to.x + Math.min(to.width / 2, 40), to.y + Math.min(to.height / 2, 60), { steps: 8 });
}

async function release(page: Page) {
  await page.mouse.up();
  // For 50 ms after a drag dnd-kit swallows clicks, so that the drop opens nothing: no person clicks that fast, a test does.
  await page.waitForTimeout(60);
}

async function drag(page: Page, name: string, target: ReturnType<typeof cell>) {
  await lift(page, name, target);
  await release(page);
}

test.describe('desk: drag', () => {
  // All five columns are on screen, also beside the open drawer.
  test.use({ viewport: { width: 2200, height: 900 } });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the phone board drags nothing');
  });

  test('a drop on another column writes the status and nothing else, keeps the focus and can be undone', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha', { tags: ['demo'], priority: 'high' });
    await app.goto('/items?view=board');
    const file = front(lif, id);
    await lift(page, 'Alpha', cell(page, 'in-progress'));
    await expect(said(page, '“Alpha” over in-progress. Set status to in-progress')).toHaveCount(1);
    await release(page);
    await expect(said(page, '“Alpha” dropped on in-progress.')).toHaveCount(1);
    await expect(said(page, 'Set status of “Alpha” to in-progress.')).toBeVisible();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    expect(rest(front(lif, id))).toBe(rest(file));
    await expect(cell(page, 'in-progress').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await undo(page).click();
    await expect(said(page, 'Restored “Alpha”.')).toBeVisible();
    await expect.poll(() => statusOf(lif, id)).toBe('todo');
    await expect(cell(page, 'todo').getByRole('button', { name: /^Alpha, / })).toBeFocused();
  });

  test('a column head takes a drop too, a drop on the own column writes nothing, and a click still opens', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    const before = front(lif, id);
    await title(page, 'Alpha').click();
    await expect(drawer(page)).toBeVisible();
    await drawer(page).getByRole('button', { name: 'Close' }).click();
    await drag(page, 'Alpha', cell(page, 'todo'));
    expect(front(lif, id)).toBe(before);
    await drag(page, 'Alpha', page.getByTestId('board-head').nth(2));
    await expect.poll(() => statusOf(lif, id)).toBe('draft');
  });

  test('a lifted card names the effect and dims what refuses it, and Escape ends the drag only', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha', { status: 'completed' });
    await lif.create('Alpine');
    await app.goto('/items?view=board&q=alp');
    await title(page, 'Alpine').click();
    await expect(drawer(page)).toBeVisible();
    const before = front(lif, id);
    await lift(page, 'Alpha', cell(page, 'scrapped'));
    await expect(hand(page)).toContainText('This item is already completed.');
    await expect(cell(page, 'scrapped')).toHaveAttribute('data-verdict', 'refused');
    await expect(cell(page, 'todo')).toHaveAttribute('data-verdict', 'write');
    await page.keyboard.press('Escape');
    await expect(hand(page)).toHaveCount(0);
    await release(page);
    await expect(drawer(page)).toBeVisible();
    expect(new URL(page.url()).searchParams.get('q')).toBe('alp');
    expect(front(lif, id)).toBe(before);
  });

  test('a finished card dropped on the other closing column is refused and stays', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha', { status: 'completed' });
    await app.goto('/items?view=board');
    const before = front(lif, id);
    await drag(page, 'Alpha', cell(page, 'scrapped'));
    await expect(said(page, '“Alpha” stays in “completed”. This item is already completed.').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(front(lif, id)).toBe(before);
  });

  test('a drop on a closing column asks its dialog with the required field; Cancel changes nothing', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    const before = front(lif, id);
    await drag(page, 'Alpha', cell(page, 'completed'));
    await expect(page.getByRole('dialog', { name: /Complete/ })).toBeVisible();
    // Nothing is written yet, so the card stands where it was.
    await expect(cell(page, 'todo').locator('[data-board-item]')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(title(page, 'Alpha')).toBeFocused();
    expect(front(lif, id)).toBe(before);
    await drag(page, 'Alpha', cell(page, 'scrapped'));
    const scrap = page.getByRole('dialog', { name: /Scrap/ });
    await expect(scrap.getByRole('button', { name: 'Scrap' })).toBeDisabled();
    await scrap.getByRole('textbox').fill('Not needed any more');
    await scrap.getByRole('button', { name: 'Scrap' }).click();
    await expect.poll(() => statusOf(lif, id)).toBe('scrapped');
    await expect(cell(page, 'scrapped').getByRole('button', { name: /^Alpha, / })).toBeFocused();
  });

  test('a drop into another lane is refused with the reason and nothing changes', async ({ lif, app, page }) => {
    const first = await lif.create('First', { type: 'epic' });
    const second = await lif.create('Second', { type: 'epic' });
    const id = await lif.create('Alpha', { parent: first });
    await lif.create('Bravo', { parent: second });
    await app.goto('/items?view=board&group=epic');
    await page.getByRole('button', { name: /^Second, / }).click();
    const before = front(lif, id);
    await lift(page, 'Alpha', cell(page, 'draft', 1));
    await expect(hand(page)).toContainText('The epic stays. To change it, use “Move to parent…”.');
    await release(page);
    await expect(said(page, '“Alpha” stays in “First”. The epic stays.').first()).toBeVisible();
    expect(front(lif, id)).toBe(before);
  });

  test('the shown cards stay still while the board changes; a changed card is a conflict with "Apply again"', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    const other = await lif.create('Bravo');
    await app.goto('/items?view=board');
    await lift(page, 'Alpha', cell(page, 'in-progress'));
    lif.update(other, { status: 'draft' });
    lif.update(id, { priority: 'high' });
    await expect.poll(() => lif.graphql<{ item: { priority: string } }>(`{ item(id: "${id}") { priority } }`)).toEqual({ item: { priority: 'high' } });
    await expect(cell(page, 'todo').getByRole('button', { name: /^Bravo, / })).toHaveCount(1);
    await release(page);
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. The item changed on disk.');
    await expect(cell(page, 'draft').getByRole('button', { name: /^Bravo, / })).toHaveCount(1);
    expect(statusOf(lif, id)).toBe('todo');
    // The board has the change once the card shows it.
    await expect(cardOf(page, 'Alpha').getByTitle('high priority')).toBeVisible();
    await banner(page).getByRole('button', { name: 'Apply again' }).click();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    await expect(banner(page)).toHaveCount(0);
  });

  test('a refused write returns the card and names the reason', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    await page.route('**/api/graphql**', async (route) => {
      if (!route.request().postData()?.includes('mutation UpdateItem')) return route.continue();
      await route.fulfill({ json: { errors: [{ message: 'the gate says no', extensions: { code: 'VALIDATION_ERROR' } }] } });
    });
    await drag(page, 'Alpha', cell(page, 'in-progress'));
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. the gate says no');
    await expect(cell(page, 'todo').getByRole('button', { name: /^Alpha, / })).toHaveCount(1);
    expect(statusOf(lif, id)).toBe('todo');
    await banner(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(banner(page)).toHaveCount(0);
  });
});

test.describe('desk: keys and menu', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'Shift and an arrow need the columns');
  });

  test('Shift with an arrow moves one column and keeps the focus; at the end it says so', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha', { status: 'in-progress' });
    await app.goto('/items?view=board');
    await title(page, 'Alpha').focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(said(page, 'No column to the left.')).toHaveCount(1);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => statusOf(lif, id)).toBe('todo');
    await expect(said(page, 'Set status of “Alpha” to todo.')).toBeVisible();
    await expect(cell(page, 'todo').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => statusOf(lif, id)).toBe('draft');
    await expect(said(page, 'Set status of “Alpha” to draft.')).toBeVisible();
    await expect(cell(page, 'draft').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(page.getByRole('dialog', { name: /Complete/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(title(page, 'Alpha')).toBeFocused();
    expect(statusOf(lif, id)).toBe('draft');
  });

  test('"s" and "Set status…" open the palette at its step, and Escape closes it', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    await title(page, 'Alpha').focus();
    await page.keyboard.press('s');
    await expect(palette(page).getByRole('option', { name: 'in-progress' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
    await expect(title(page, 'Alpha')).toBeFocused();
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await entry(page, 'Set status…').click();
    await palette(page).getByRole('option', { name: 'in-progress' }).click();
    await expect(said(page, 'Set status of “Alpha” to in-progress.')).toBeVisible();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    await expect(cell(page, 'in-progress').getByRole('button', { name: /^Alpha, / })).toBeFocused();
  });

  test('"Move to parent…" returns the focus to its card, not to the drawer of another item', async ({ lif, app, page }) => {
    const first = await lif.create('First', { type: 'epic' });
    const later = await lif.create('Later', { type: 'epic' });
    await lif.create('Alpha', { parent: first });
    // Work under way in both epics: both lanes start open.
    await lif.create('Bravo', { parent: first, status: 'in-progress' });
    await lif.create('Charlie', { parent: later, status: 'in-progress' });
    await app.goto('/items?view=board&group=epic');
    await title(page, 'Bravo').click();
    await expect(drawer(page)).toBeVisible();
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await entry(page, 'Move to parent…').click();
    await palette(page).getByRole('option', { name: /Later/ }).click();
    await expect(said(page, 'Moved “Alpha” to “Later”.')).toBeVisible();
    await expect(title(page, 'Alpha')).toBeFocused();
  });

  /** Opens the form of `name` from its card and types; editing covers the board, collapsed it is in reach again. */
  async function change(page: Page, name: string) {
    await page.getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
    await entry(page, 'Edit').click();
    await drawer(page).getByRole('textbox', { name: 'Title' }).fill(`${name} changed`);
    await drawer(page).getByRole('button', { name: 'Collapse' }).click();
  }

  test('an item whose form has changes takes no move', async ({ lif, app, page }) => {
    await page.setViewportSize({ width: 2200, height: 900 });
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    await change(page, 'Alpha');
    await title(page, 'Alpha').focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. Save or cancel the changes of the form first.');
    expect(statusOf(lif, id)).toBe('todo');
  });

  test('"Archive all" is off with the reason while the form of one of its items has changes', async ({ lif, app, page }) => {
    await page.setViewportSize({ width: 2200, height: 900 });
    await lif.create('Bravo', { status: 'completed' });
    await app.goto('/items?view=board');
    await change(page, 'Bravo');
    const all = page.getByRole('button', { name: 'Archive all 1 completed cards' });
    await expect(all).toBeDisabled();
    await expect(all).toHaveAttribute('title', 'Save or cancel the changes of the form first.');
  });

  test('while the server is away a move is refused with the reason', async ({ lif, app, page }) => {
    await lif.create('Alpha');
    await lif.create('Bravo', { status: 'completed' });
    await app.goto('/items?view=board');
    await expect(title(page, 'Alpha')).toBeVisible();
    await lif.stopServer();
    await expect(page.getByRole('button', { name: 'New item' })).toBeDisabled({ timeout: 15_000 });
    await title(page, 'Alpha').focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed.');
    await expect(page.getByRole('button', { name: 'Archive all 1 completed cards' })).toBeDisabled();
    await lif.startServer();
  });
});

test.describe('touch on the desk board', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 700 } });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'one width of its own');
  });

  type Point = { x: number; y: number };
  const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', at?: Point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  async function swipe(cdp: CDPSession, from: Point, to: Point) {
    await touch(cdp, 'touchStart', from);
    for (let step = 1; step <= 8; step++) await touch(cdp, 'touchMove', { x: from.x + ((to.x - from.x) * step) / 8, y: from.y + ((to.y - from.y) * step) / 8 });
  }

  /** Ten cards in todo, the first one Alpha, once nothing on the page moves any more. */
  async function board(lif: Lif, page: Page, app: { goto: (path: string) => Promise<unknown> }) {
    const id = await lif.create('Alpha', { priority: 'critical' });
    for (let at = 0; at < 9; at++) await lif.create(`Filler ${at}`);
    await app.goto('/items?view=board');
    await expect(page.getByRole('status').filter({ hasText: '10 cards' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    return { id, cdp: await page.context().newCDPSession(page), card: (await cardOf(page, 'Alpha').boundingBox())! };
  }

  test('a finger on the card claims nothing: it scrolls, and a long press lifts nothing', async ({ lif, app, page }) => {
    const { id, cdp, card } = await board(lif, page, app);
    const middle = { x: card.x + 90, y: card.y + 30 };
    await touch(cdp, 'touchStart', middle);
    await page.waitForTimeout(700);
    await expect(hand(page)).toHaveCount(0);
    await touch(cdp, 'touchEnd');
    // The test browser does not scroll for a synthetic finger: what keeps scrolling is that no card claims the touch.
    expect(await cardOf(page, 'Alpha').evaluate((element) => [element, ...element.querySelectorAll('[data-board-target]')].map((each) => getComputedStyle(each).touchAction))).toEqual(['auto', 'auto']);
    await swipe(cdp, middle, { x: middle.x, y: middle.y + 150 });
    await expect(hand(page)).toHaveCount(0);
    await touch(cdp, 'touchEnd');
    expect(statusOf(lif, id)).toBe('todo');
  });

  test('the grip lifts the card and drags it to another column', async ({ lif, app, page }) => {
    const { id, cdp } = await board(lif, page, app);
    const grip = (await cardOf(page, 'Alpha').locator('[data-grip]').boundingBox())!;
    expect(grip.width).toBeGreaterThanOrEqual(44);
    expect(grip.height).toBeGreaterThanOrEqual(44);
    // The first column is in progress, left of the card.
    const target = (await cell(page, 'in-progress').boundingBox())!;
    await swipe(cdp, { x: grip.x + 14, y: grip.y + 30 }, { x: target.x + 60, y: grip.y + 30 });
    await expect(hand(page)).toContainText('Set status to in-progress');
    await touch(cdp, 'touchEnd');
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
  });
});

test.describe('archive', () => {
  /** A finished item written as a file, older than one the CLI creates. */
  const finished = (lif: Lif, count: number) => {
    for (let at = 0; at < count; at++) {
      const id = `demo-done${String(at).padStart(2, '0')}`;
      writeFileSync(join(lif.lifPath, `${id}--done.md`), `---\n# ${id}\ntitle: Done ${String(at).padStart(2, '0')}\nstatus: completed\ntype: task\ncreated_at: 2026-01-01T00:00:00Z\nupdated_at: 2026-01-01T00:00:${String(at).padStart(2, '0')}Z\n---\n`);
    }
  };
  const archived = (lif: Lif) => {
    try {
      return readdirSync(join(lif.lifPath, 'archive')).filter((file) => file.endsWith('.md')).length;
    } catch {
      return 0;
    }
  };
  /** The button of the completed column; a phone shows that status first. */
  const openCompleted = async (page: Page, phone: boolean, count: number) => {
    if (phone) await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: `completed ${count}` }).click();
    return page.getByRole('button', { name: `Archive all ${count} completed cards` });
  };

  test('a finished card leaves by its menu without a question, and Undo brings it back', async ({ lif, app, page }, testInfo) => {
    await lif.create('Alpha', { status: 'completed' });
    await lif.create('Bravo', { status: 'completed' });
    await app.goto('/items?view=board');
    if (testInfo.project.name === 'phone') await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: 'completed 2' }).click();
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await expect(page.getByRole('menuitem').filter({ hasText: /^(Archive|Delete)$/ })).toHaveText(['Archive', 'Delete']);
    await entry(page, 'Archive').click();
    await expect(said(page, 'Archived “Alpha”.')).toBeVisible();
    await expect(title(page, 'Alpha')).toHaveCount(0);
    await expect(title(page, 'Bravo')).toBeFocused();
    await undo(page).click();
    await expect(title(page, 'Alpha')).toBeVisible();
  });

  test('"Archive all" takes every card of the column, also behind the cap, and Undo brings all back', async ({ lif, app, page }, testInfo) => {
    finished(lif, 23);
    await lif.waitCount(23);
    await app.goto('/items?view=board');
    const button = await openCompleted(page, testInfo.project.name === 'phone', 23);
    await button.click();
    await expect(said(page, 'Archived 23 items.')).toBeVisible();
    await expect(page.locator('[data-board-item]')).toHaveCount(0);
    expect(archived(lif)).toBe(23);
    await undo(page).click();
    await expect(said(page, 'Restored 23 items.')).toBeVisible();
    await expect.poll(() => archived(lif)).toBe(0);
  });

  test('a refused batch names the item and moves nothing', async ({ lif, app, page }, testInfo) => {
    finished(lif, 3);
    await lif.waitCount(3);
    // A folder where the archive would put the file of one of them.
    mkdirSync(join(lif.lifPath, 'archive', 'demo-done01--done.md'), { recursive: true });
    await app.goto('/items?view=board');
    const button = await openCompleted(page, testInfo.project.name === 'phone', 3);
    await button.click();
    await expect(said(page, '“Done 01” was not archived')).toBeVisible();
    await expect(page.locator('[data-board-item]')).toHaveCount(3);
    expect(readdirSync(join(lif.lifPath, 'archive'))).toEqual(['demo-done01--done.md']);
  });
});

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('a card moves by its menu, and nothing that drags is loaded', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    const chunks: string[] = [];
    page.on('request', (request) => chunks.push(request.url()));
    await app.goto('/items?view=board');
    await expect(page.locator('[data-grip]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await entry(page, 'Set status…').click();
    await palette(page).getByRole('option', { name: 'in-progress' }).click();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    expect(chunks.filter((url) => /\/board-grid-/.test(url))).toEqual([]);
  });
});
