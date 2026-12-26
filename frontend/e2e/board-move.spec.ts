import type { CDPSession, Page } from '@playwright/test';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './app';
import { columnEntry, columnHead } from './pages';

// Moving a card on the Board (drag, keys, menu, touch) and taking finished cards to the archive.

const cardOf = (page: Page, title: string) => page.locator('[data-board-item]', { has: page.getByRole('button', { name: new RegExp(`^${title}, `) }) });
const title = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) });
// The columns of a new project, in order.
const COLUMNS = ['draft', 'todo', 'in-progress', 'completed', 'scrapped'] as const;
const cell = (page: Page, status: (typeof COLUMNS)[number], lane = 0) => page.getByTestId('board-cell').nth(lane * COLUMNS.length + COLUMNS.indexOf(status));
const said = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });
const banner = (page: Page) => page.getByTestId('board-banner');
const hand = (page: Page) => page.getByTestId('board-hand');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const drawer = (page: Page) => page.getByRole('dialog');

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];

/** Holds every `UpdateItem` until `release()`, as a slow gate of the project would. */
async function slowWrites(page: Page) {
  let release = () => {};
  const open = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/graphql**', async (route) => {
    if (route.request().postData()?.includes('mutation UpdateItem')) await open;
    await route.continue();
  });
  return release;
}

/** Keeps back what the live feed sends from the moment `hold()` is called, until `release()`. */
async function slowFeed(page: Page) {
  let held: (string | Buffer)[] | undefined;
  let send = (_: string | Buffer) => {};
  await page.routeWebSocket(/\/api\/graphql/, (socket) => {
    const server = socket.connectToServer();
    send = (message) => socket.send(message);
    server.onMessage((message) => (held ? held.push(message) : socket.send(message)));
  });
  return {
    hold: () => (held = []),
    release: () => {
      held?.forEach(send);
      held = undefined;
    }
  };
}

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
    await drag(page, 'Alpha', page.getByTestId('board-head').nth(COLUMNS.indexOf('in-progress')));
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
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
    // The card in the hand has no menu that could not be used.
    await expect(hand(page).locator('button[aria-label^="Actions for"]')).toHaveCount(0);
    // A refusing column is dim: not the ground of a column, and its text is not the text of a card.
    const ground = (at: ReturnType<typeof cell>) => at.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(await ground(cell(page, 'scrapped'))).not.toBe(await ground(cell(page, 'todo')));
    const ink = (name: string) => cardOf(page, name).getByTitle(name, { exact: true }).locator('span').evaluate((element) => getComputedStyle(element).color);
    expect(await ink('Alpine')).not.toBe(await cardOf(page, 'Alpha').getByText('Alpha', { exact: true }).first().evaluate((element) => getComputedStyle(element).color));
    await expect(cell(page, 'scrapped')).toHaveAttribute('data-verdict', 'refused');
    await expect(cell(page, 'todo')).toHaveAttribute('data-verdict', 'write');
    await page.keyboard.press('Escape');
    await expect(hand(page)).toHaveCount(0);
    await expect(said(page, '“Alpha” stays in completed.')).toHaveCount(1);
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
    await lif.create('Charlie');
    // The toolbar counts the new card: the page has both changes, the board shows none of them.
    await expect(page.getByRole('status').filter({ hasText: '3 cards' })).toBeVisible();
    await expect(cell(page, 'todo').locator('[data-board-item]')).toHaveCount(2);
    await expect(cell(page, 'todo').getByRole('button', { name: /^Bravo, / })).toHaveCount(1);
    await release(page);
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. The item changed on disk.');
    await expect(cell(page, 'draft').getByRole('button', { name: /^Bravo, / })).toHaveCount(1);
    expect(statusOf(lif, id)).toBe('todo');
    // The board has the change once the card shows it.
    await expect(cardOf(page, 'Alpha').getByTitle('high priority')).toBeVisible();
    await expect(said(page, /dropped on/)).toHaveCount(0);
    await banner(page).getByRole('button', { name: 'Apply again' }).press('Enter');
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    await expect(banner(page)).toHaveCount(0);
    await expect(title(page, 'Alpha')).toBeFocused();
  });

  test('while the write runs the card stands in its new column, and another move is refused, also the one back', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    await app.goto('/items?view=board');
    const answer = await slowWrites(page);
    await drag(page, 'Alpha', cell(page, 'in-progress'));
    await expect(cell(page, 'in-progress').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await drag(page, 'Alpha', cell(page, 'todo'));
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. A change of this item is still on its way.');
    answer();
    await expect(said(page, 'Set status of “Alpha” to in-progress.')).toBeVisible();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
  });

  test('a card is held until the list has its new version', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha');
    const feed = await slowFeed(page);
    await app.goto('/items?view=board');
    await title(page, 'Alpha').focus();
    feed.hold();
    // The server has answered; only the list does not have the new version yet.
    const answered = page.waitForResponse((response) => !!response.request().postData()?.includes('mutation UpdateItem'));
    await page.keyboard.press('Shift+ArrowRight');
    await (await answered).finished();
    await page.waitForTimeout(200);
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. A change of this item is still on its way.');
    feed.release();
    await expect(said(page, 'Set status of “Alpha” to in-progress.')).toBeVisible();
    expect(statusOf(lif, id)).toBe('in-progress');
  });

  test('a parent changed during the drag is a conflict, not a refusal of the lane; "Apply again" moves in the new lane', async ({ lif, app, page }) => {
    const first = await lif.create('First', { type: 'epic' });
    const second = await lif.create('Second', { type: 'epic' });
    const id = await lif.create('Alpha', { parent: first });
    await lif.create('Bravo', { parent: second });
    await app.goto('/items?view=board&group=epic');
    await lift(page, 'Alpha', cell(page, 'in-progress'));
    lif.run(['update', id, '--parent', second]);
    await lif.create('Charlie');
    await expect(page.getByRole('status').filter({ hasText: '3 cards' })).toBeVisible();
    await release(page);
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. The item changed on disk.');
    await banner(page).getByRole('button', { name: 'Apply again' }).click();
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    expect(front(lif, id)).toContain(`parent: ${second}`);
  });

  test('a folded lane refuses at its head, with the line', async ({ lif, app, page }) => {
    const first = await lif.create('First', { type: 'epic' });
    const second = await lif.create('Second', { type: 'epic' });
    const id = await lif.create('Alpha', { parent: first });
    await lif.create('Bravo', { parent: second });
    await app.goto('/items?view=board&group=epic');
    const head = page.getByRole('button', { name: /^Second, / });
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    const before = front(lif, id);
    await lift(page, 'Alpha', head as ReturnType<typeof cell>);
    await expect(hand(page)).toContainText('The epic stays. To change it, use “Move to parent…”.');
    await release(page);
    await expect(said(page, '“Alpha” stays in “First”. The epic stays.').first()).toBeVisible();
    await expect(said(page, /stays in todo/)).toHaveCount(0);
    expect(front(lif, id)).toBe(before);
  });

  test('the card in the hand and its line stay inside the window', async ({ lif, app, page }) => {
    await lif.create('Alpha', { status: 'completed' });
    await page.setViewportSize({ width: 1440, height: 800 });
    await app.goto('/items?view=board');
    const card = (await cardOf(page, 'Alpha').boundingBox())!;
    await page.mouse.move(card.x + 10, card.y + 5);
    await page.mouse.down();
    await page.mouse.move(card.x + 30, card.y + 5, { steps: 3 });
    const board = (await page.locator('[data-board]').boundingBox())!;
    // Into the lower right corner of the board, over the column that refuses the card.
    await page.mouse.move(board.x + board.width - 30, board.y + board.height - 60, { steps: 8 });
    const line = hand(page).getByText('This item is already completed.');
    await expect(line).toBeVisible();
    for (const part of [hand(page).locator('li'), line]) {
      await expect
        .poll(async () => {
          const box = (await part.boundingBox())!;
          return box.x + box.width <= 1432 && box.y + box.height <= 792;
        })
        .toBe(true);
    }
    await page.keyboard.press('Escape');
    await release(page);
  });

  test('the card in the hand stays at the pointer while the board scrolls further than a screen, down and up', async ({ lif, app, page }) => {
    lif.writeItems(40);
    await lif.waitCount(40);
    await page.setViewportSize({ width: 1440, height: 700 });
    await app.goto('/items?view=board');
    const box = page.locator('[data-board]');
    const li = hand(page).locator('li');
    const column = (await page.getByTestId('board-cell').nth(1).boundingBox())!;
    /** Lifts the card at the middle of the todo column, scrolls the board to `top` and looks for the card in hand beside the still pointer. */
    const carry = async (top: number) => {
      const x = column.x + 60;
      // The first card from the middle of the window down, and where in it that point is.
      let at: { y: number; grab: number } | null = null;
      await expect
        .poll(async () => {
          at = await page.evaluate((x) => {
            // No card stands there before the board is drawn.
            for (let y = 400; y < window.innerHeight; y += 4) {
              const card = document.elementFromPoint(x, y)?.closest('[data-board-item]');
              if (card) return { y, grab: y - card.getBoundingClientRect().top };
            }
            return null;
          }, x);
          return at;
        })
        .not.toBeNull();
      const { y, grab } = at!;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 12, y, { steps: 3 });
      await box.evaluate((element, to) => element.scrollTo({ top: to }), top);
      await expect.poll(() => box.evaluate((element) => element.scrollTop)).toBe(top);
      await page.mouse.move(x + 13, y);
      await expect.poll(async () => Math.abs((await li.boundingBox())!.y - (y - grab))).toBeLessThanOrEqual(3);
      await expect(li).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await release(page);
    };
    await carry(1500);
    await box.evaluate((element) => element.scrollTo({ top: 1500 }));
    await carry(0);
  });

  test('a drag that ends without a drop brings its card back into view', async ({ lif, app, page }) => {
    await lif.create('Alpha', { status: 'in-progress' });
    await page.setViewportSize({ width: 1000, height: 800 });
    await app.goto('/items?view=board');
    const box = page.locator('[data-board]');
    await lift(page, 'Alpha', cell(page, 'todo'));
    await box.evaluate((element) => element.scrollTo({ left: element.scrollWidth }));
    await expect.poll(() => box.evaluate((element) => element.scrollLeft)).toBeGreaterThan(200);
    await page.keyboard.press('Escape');
    await release(page);
    await expect(title(page, 'Alpha')).toBeInViewport({ ratio: 1 });
    await expect(title(page, 'Alpha')).toBeFocused();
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
    await expect(said(page, /dropped on/)).toHaveCount(0);
    await banner(page).getByRole('button', { name: 'Dismiss' }).press('Enter');
    await expect(banner(page)).toHaveCount(0);
    await expect(title(page, 'Alpha')).toBeFocused();
  });
});

test.describe('desk: keys and menu', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'Shift and an arrow need the columns');
  });

  test('Shift with an arrow moves one column and keeps the focus; at the end it says so', async ({ lif, app, page }) => {
    const id = await lif.create('Alpha', { status: 'draft' });
    await app.goto('/items?view=board');
    await title(page, 'Alpha').focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(said(page, 'No column to the left.')).toHaveCount(1);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => statusOf(lif, id)).toBe('todo');
    await expect(said(page, 'Set status of “Alpha” to todo.')).toBeVisible();
    await expect(cell(page, 'todo').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => statusOf(lif, id)).toBe('in-progress');
    await expect(said(page, 'Set status of “Alpha” to in-progress.')).toBeVisible();
    await expect(cell(page, 'in-progress').getByRole('button', { name: /^Alpha, / })).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(page.getByRole('dialog', { name: /Complete/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(title(page, 'Alpha')).toBeFocused();
    expect(statusOf(lif, id)).toBe('in-progress');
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
    await expect(page.getByRole('menuitem')).toHaveText([/^Open/, /^Edit/, /^Show in Roadmap/, /^Set status…/, /^Complete/, /^Scrap/, /^Move to parent…/, /^Copy/, /^Delete/]);
    await expect(entry(page, 'Set status…').locator('svg')).toHaveClass(/lucide-arrow-right-left/);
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
    const all = await columnEntry(page, 'completed', 'Archive all 1');
    await expect(all).toBeDisabled();
    await expect(all).toHaveAccessibleDescription('Save or cancel the changes of the form first.');
  });

  test('while the server is away a move is refused with the reason', async ({ lif, app, page }) => {
    await lif.create('Alpha');
    await lif.create('Bravo', { status: 'completed' });
    await app.goto('/items?view=board');
    await expect(title(page, 'Alpha')).toBeVisible();
    // The menu of a column loads on its first use: once here, before the server is away.
    await columnHead(page, 'completed').click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await lif.stopServer();
    await expect(page.getByRole('button', { name: 'New item' })).toBeDisabled({ timeout: 15_000 });
    await title(page, 'Alpha').focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(banner(page)).toContainText('“Alpha”: Nothing was changed. The list may be out of date. Changes are paused.');
    // Off, with its reason under it.
    const all = await columnEntry(page, 'completed', 'Archive all 1');
    await expect(all).toBeDisabled();
    await expect(all).toHaveAccessibleDescription('The list may be out of date. Changes are paused.');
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

  test('a tap on the grip opens the item', async ({ lif, app, page }) => {
    await board(lif, page, app);
    await cardOf(page, 'Alpha').locator('[data-grip]').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('the grip lifts the card and drags it to another column', async ({ lif, app, page }) => {
    const { id, cdp } = await board(lif, page, app);
    const grip = (await cardOf(page, 'Alpha').locator('[data-grip]').boundingBox())!;
    expect(grip.width).toBeGreaterThanOrEqual(44);
    expect(grip.height).toBeGreaterThanOrEqual(44);
    // The first column is draft, left of the card.
    const target = (await cell(page, 'draft').boundingBox())!;
    await swipe(cdp, { x: grip.x + 14, y: grip.y + 30 }, { x: target.x + 60, y: grip.y + 30 });
    await expect(hand(page)).toContainText('Set status to draft');
    await touch(cdp, 'touchEnd');
    await expect.poll(() => statusOf(lif, id)).toBe('draft');
    // The grip takes no focus: the drop gives it to the card.
    await expect(title(page, 'Alpha')).toBeFocused();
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
    if (phone) return page.getByRole('button', { name: `Archive all ${count} completed cards` });
    return columnEntry(page, 'completed', `Archive all ${count}`);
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

  test('"Archive all" by keyboard puts the focus on the first card of the board, in view', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the columns of the desk board');
    await lif.create('Alpha');
    await lif.create('Bravo');
    finished(lif, 2);
    await lif.waitCount(4);
    await page.setViewportSize({ width: 1000, height: 800 });
    await app.goto('/items?view=board');
    // Another card than the first is the current one.
    await title(page, 'Bravo').focus();
    await columnHead(page, 'completed').focus();
    // Enter opens the menu on "Show all in the list", the entry below is "Archive all".
    await page.keyboard.press('Enter');
    const all = page.getByRole('menuitem', { name: 'Archive all 2' });
    await expect(page.getByRole('menuitem', { name: 'Show all in the list' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(all).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Archived 2 items.')).toBeVisible();
    await expect(title(page, 'Alpha')).toBeFocused();
    await expect(title(page, 'Alpha')).toBeInViewport({ ratio: 1 });
  });

  test('"Archive all" takes what search and lanes leave, and no more', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the columns of the desk board');
    const first = await lif.create('First', { type: 'epic' });
    const second = await lif.create('Second', { type: 'epic' });
    await lif.create('Poster one', { parent: first, status: 'completed' });
    await lif.create('Poster two', { parent: second, status: 'completed' });
    await lif.create('Ticket', { parent: first, status: 'completed' });
    await app.goto(`/items?view=board&group=epic&lane=${first}&q=poster`);
    await (await columnEntry(page, 'completed', 'Archive all 1')).click();
    await expect(said(page, 'Archived “Poster one”.')).toBeVisible();
    expect(archived(lif)).toBe(1);
  });

  test('an "Archive all" that another request replaces before its code is there leaves the button ready', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the columns of the desk board');
    await lif.create('Alpha');
    finished(lif, 2);
    await lif.waitCount(3);
    let load = () => {};
    const held = new Promise<void>((resolve) => (load = resolve));
    await page.route(/\/item-action-flow-[^/]*\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await app.goto('/items?view=board');
    await (await columnEntry(page, 'completed', 'Archive all 2')).click();
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await entry(page, 'Complete').click();
    load();
    await expect(page.getByRole('dialog', { name: /Complete/ })).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(await columnEntry(page, 'completed', 'Archive all 2')).toBeEnabled();
    expect(archived(lif)).toBe(0);
  });

  test('an "Archive all" whose code does not load leaves the button ready, also the second time', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the columns of the desk board');
    finished(lif, 2);
    await lif.waitCount(2);
    await page.route(/\/item-action-flow-[^/]*\.js$/, (route) => route.abort());
    await app.goto('/items?view=board');
    await (await columnEntry(page, 'completed', 'Archive all 2')).click();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    const again = await columnEntry(page, 'completed', 'Archive all 2');
    await expect(again).toBeEnabled();
    await again.click();
    // Two frames: a column that stays busy is drawn so by then, and the look below cannot pass before it.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(await columnEntry(page, 'completed', 'Archive all 2')).toBeEnabled();
    expect(archived(lif)).toBe(0);
  });

  test('the end of an earlier "Archive all" leaves a later one busy', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the columns of the desk board');
    finished(lif, 2);
    await lif.create('Gone', { status: 'scrapped' });
    await lif.waitCount(3);
    // Every batch write waits for its own release, in the order sent.
    const writes: (() => void)[] = [];
    await page.route('**/api/graphql**', async (route) => {
      if (route.request().postData()?.includes('mutation UpdateItems')) await new Promise<void>((resolve) => writes.push(resolve));
      await route.continue();
    });
    await app.goto('/items?view=board');
    await (await columnEntry(page, 'completed', 'Archive all 2')).click();
    await expect.poll(() => writes.length).toBe(1);
    await (await columnEntry(page, 'scrapped', 'Archive all 1')).click();
    await expect.poll(() => writes.length).toBe(2);
    writes[0]!();
    await expect(said(page, 'Archived 2 items.')).toBeVisible();
    await expect(await columnEntry(page, 'scrapped', 'Archiving…')).toBeDisabled();
    await page.keyboard.press('Escape');
    writes[1]!();
    await expect.poll(() => archived(lif)).toBe(3);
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

  test('Undo keeps the place and the focus', async ({ lif, app, page }) => {
    for (let at = 0; at < 15; at++) await lif.create(`Filler ${String(at).padStart(2, '0')}`);
    const id = await lif.create('Zulu');
    await app.goto('/items?view=board');
    await page.getByRole('button', { name: /^Filler 00, / }).focus();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole('button', { name: 'Actions for Zulu', exact: true }).click();
    await entry(page, 'Set status…').click();
    await palette(page).getByRole('option', { name: 'draft' }).click();
    await expect.poll(() => statusOf(lif, id)).toBe('draft');
    await expect(palette(page)).toHaveCount(0);
    await expect(cardOf(page, 'Zulu')).toHaveCount(0);
    await undo(page).click();
    await expect.poll(() => statusOf(lif, id)).toBe('todo');
    // On its title or its menu, and on screen.
    await expect(cardOf(page, 'Zulu').locator(':focus')).toHaveCount(1);
    await expect(title(page, 'Zulu')).toBeInViewport();
  });

  test('"Archive all" says below why it is off', async ({ lif, app, page }) => {
    await lif.create('Bravo', { status: 'completed' });
    await app.goto('/items?view=board');
    await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: 'completed 1' }).click();
    await expect(title(page, 'Bravo')).toBeVisible();
    await lif.stopServer();
    await expect(page.getByRole('button', { name: 'Archive all 1 completed cards' })).toBeDisabled({ timeout: 15_000 });
    await expect(page.getByText('The list may be out of date. Changes are paused.')).toBeVisible();
    await lif.startServer();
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
