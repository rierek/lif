import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { closeColumns, ItemToolbarPage, openColumns, viewButton } from './pages';

// The Board view of the items page against the real server: its columns and cards, the keys and the drawer, live changes and states.

/** Writes item files as an editor or a checkout would: statuses the CLI would not set and times in a chosen order. */
function writeFiles(lif: { lifPath: string; projectDir: string }, items: { slug: string; title: string; status: string; type?: string; updated?: string }[]) {
  const prefix = /^\s*prefix:\s*(\S+)/m.exec(readFileSync(join(lif.projectDir, '.lif.yml'), 'utf-8'))![1];
  for (const { slug, title, status, type = 'task', updated = '2026-11-01T09:00:00Z' } of items) {
    const id = `${prefix}${slug}`;
    writeFileSync(join(lif.lifPath, `${id}--${slug}.md`), `---\n# ${id}\ntitle: ${title}\nstatus: ${status}\ntype: ${type}\ncreated_at: ${updated}\nupdated_at: ${updated}\n---\n`);
  }
}

const board = (page: Page) => page.getByRole('region', { name: 'Board' });
const card = (page: Page, title: string) => board(page).getByRole('button', { name: new RegExp(`^${title}, `) });
const heads = (page: Page) => page.getByTestId('board-head');
const drawer = (page: Page) => page.getByRole('dialog');
const view = (page: Page) => new URL(page.url()).searchParams;

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('one status at a time, picked from a strip of all statuses, without the grid', async ({ page, lif, app }) => {
    await lif.create('Book the hall', { status: 'in-progress' });
    await lif.create('Print the poster');
    const chunks: string[] = [];
    page.on('request', (request) => chunks.push(request.url()));
    await app.goto('/items?view=board');
    const strip = page.getByRole('group', { name: 'Status' });
    await expect(strip.locator('button[aria-pressed]')).toHaveText([/^draft 0/, /^todo 1/, /^in-progress 1/, /^completed 0/, /^scrapped 0/]);
    await expect(page.getByRole('button', { name: /^Book the hall, / })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Print the poster, / })).toHaveCount(0);
    await strip.getByRole('button', { name: 'todo 1' }).click();
    await page.getByRole('button', { name: /^Print the poster, / }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('button', { name: /^Print the poster, / })).toBeFocused();
    // The grid, and with it what drags, stays off a phone.
    expect(chunks.filter((url) => /\/board-grid-/.test(url))).toEqual([]);
  });

  test('the focus stays on a card when another leaves the status, also while its menu is open', async ({ page, lif, app }) => {
    const alpha = await lif.create('Alpha');
    const beta = await lif.create('Beta');
    await lif.create('Gamma');
    await app.goto('/items?view=board');
    const title = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}, `) });
    await title('Alpha').focus();
    lif.update(alpha, { status: 'in-progress' });
    await expect(title('Beta')).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    lif.update(beta, { status: 'in-progress' });
    await expect(title('Gamma')).toBeFocused();
  });

  test('a search that empties the picked status says so and leads to the cards', async ({ page, lif, app }) => {
    await lif.create('Book the hall', { status: 'in-progress' });
    await lif.create('Print the poster');
    await app.goto('/items?view=board');
    await (await new ItemToolbarPage(page).openSearch()).fill('poster');
    await expect(page.getByText('No cards in in-progress.')).toBeVisible();
    await page.getByRole('button', { name: 'Show todo' }).click();
    await expect(page.getByRole('button', { name: /^Print the poster, / })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Status' }).getByRole('button', { name: 'todo 1' })).toBeFocused();
  });

  test('a status picked far down starts at its first card, and Back returns to the place left', async ({ page, lif, app }) => {
    writeFiles(lif, Array.from({ length: 60 }, (_, i) => ({ slug: `p${i}`, title: `Card ${i}`, status: i < 30 ? 'todo' : 'completed' })));
    await app.goto('/items?view=board');
    const strip = page.getByRole('group', { name: 'Status' });
    const first = page.locator('[data-board-item][aria-posinset="1"]');
    // The server takes the files in one by one: all of them are there before the first pick.
    await expect(strip.getByRole('button', { name: 'completed 30' })).toBeVisible();
    await strip.getByRole('button', { name: 'todo 30' }).click();
    await expect(first).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await strip.getByRole('button', { name: /^completed \d/ }).click();
    await expect(first).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const left = await page.evaluate(() => window.scrollY);
    await page.getByRole('button', { name: 'Show all in the list' }).click();
    await expect(page.getByRole('button', { name: /^View: List/ })).toBeVisible();
    await page.goBack();
    await expect(strip.getByRole('button', { name: /^completed \d/ })).toBeFocused();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - left)).toBeLessThan(3);
  });

  test('every status of the strip can be reached, also with seven of them', async ({ page, lif, app }) => {
    writeFiles(lif, ['in-progress', 'todo', 'draft', 'completed', 'scrapped', 'accepted', 'to-review'].map((status, i) => ({ slug: `s${i}`, title: `Card ${i}`, status })));
    await lif.waitCount(7);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await app.goto('/items?view=board');
      const group = page.getByRole('group', { name: 'Status' });
      const more = page.getByRole('button', { name: 'More statuses' });
      await expect(more).toBeVisible();
      // No option is clipped by its group.
      expect(await group.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await group.evaluate((el) => {
        const strip = el.parentElement!.parentElement!;
        strip.scrollTo(strip.scrollWidth, 0);
      });
      await expect(more).toHaveCount(0);
      await expect(group.getByRole('button').last()).toBeInViewport({ ratio: 1 });
    }
  });

  test('a long status draws only the cards in view', async ({ page, lif, app }) => {
    lif.writeItems(300);
    await app.goto('/items?view=board');
    const cards = page.locator('[data-board-item]');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeLessThan(30);
    // The neighbours of the current card stay drawn wherever the page is, so Tab reaches them.
    await page.locator('[data-board-item][aria-posinset="1"] [data-board-target]').focus();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('[data-board-item][aria-posinset="2"]')).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('[data-board-item][aria-posinset="300"]')).toBeInViewport();
    await expect(page.getByRole('group', { name: 'Status' })).toBeInViewport();
    expect(await cards.count()).toBeLessThan(30);
  });
});

test.describe('desk', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
  });

  test('the switch and the palette show the board with the same search, and Back returns', async ({ page, lif, app }) => {
    await lif.create('Print the poster');
    await lif.create('Book the hall', { status: 'in-progress' });
    await app.goto('/items?q=poster');
    await viewButton(page).click();
    await page.getByRole('menuitemradio', { name: 'Board' }).click();
    await expect(card(page, 'Print the poster')).toBeVisible();
    await expect(viewButton(page)).toBeFocused();
    await expect(card(page, 'Book the hall')).toHaveCount(0);
    await expect(new ItemToolbarPage(page).search()).toHaveValue('poster');
    await expect(page.locator('[data-slot="result"]')).toHaveText('1 of 2');
    await page.goBack();
    await expect(viewButton(page)).toHaveAccessibleName('View: List');
    await expect(page.getByRole('grid', { name: 'Items' })).toBeVisible();

    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('dialog').getByRole('combobox').fill('show as board');
    await page.keyboard.press('Enter');
    await expect(card(page, 'Print the poster')).toBeFocused();
    await expect(new ItemToolbarPage(page).search()).toHaveValue('poster');
    await page.goBack();
    await expect(page.getByRole('grid', { name: 'Items' })).toBeVisible();
  });

  test('one column per status with its cards, the card with parent, priority and blocked mark; containers are no cards until asked', async ({ page, lif, app }) => {
    const fair = await lif.create('Summer fair', { type: 'epic' });
    const stalls = await lif.create('Stalls', { type: 'feature', parent: fair });
    const poster = await lif.create('Print the poster', { priority: 'high', parent: fair });
    const chairs = await lif.create('Order the chairs', { parent: stalls, blockedBy: poster });
    writeFiles(lif, [{ slug: 'wait', title: 'Wait for the print shop', status: 'waiting' }]);
    await lif.waitCount(5);
    await app.goto('/items?view=board');

    await expect(heads(page)).toHaveText([/^draft 0$/, /^todo 3$/, /^in-progress 0$/, /^completed 0$/, /^scrapped 0$/, /^waiting 1/]);
    await expect(heads(page).last()).toHaveAttribute('title', 'This status is not configured.');
    await expect(card(page, 'Print the poster')).toHaveAccessibleName(`Print the poster, todo, task ${poster}, high priority, in “Summer fair”`);
    await expect(card(page, 'Order the chairs')).toHaveAccessibleName(`Order the chairs, todo, task ${chairs}, blocked, in “Stalls”`);
    // Priority, then type: the high task before the feature and the normal task.
    await expect(board(page).getByRole('list', { name: 'todo, 3 cards' }).locator('[data-board-target]')).toHaveText(['Print the poster', 'Stalls', 'Order the chairs']);
    await expect(card(page, 'Summer fair')).toHaveCount(0);

    await viewButton(page).click();
    await page.getByRole('menuitemcheckbox', { name: 'Show containers' }).click();
    await page.keyboard.press('Escape');
    await expect(card(page, 'Summer fair')).toBeVisible();
    expect(view(page).get('containers')).toBe('1');
  });

  test('a finished column shows its 20 newest cards and leads to all of them in the list, newest first', async ({ page, lif, app }) => {
    const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}T09:00:00Z`;
    writeFiles(lif, Array.from({ length: 22 }, (_, i) => ({ slug: `done${i + 1}`, title: `Stall ${i + 1} booked`, status: 'completed', updated: day(i + 1) })));
    writeFiles(lif, [{ slug: 'other', title: 'Call the baker', status: 'completed', updated: day(28) }]);
    await lif.waitCount(23);
    await app.goto('/items?view=board&q=stall');
    const column = board(page).getByRole('list', { name: 'completed, 22 cards' });
    await expect(column.locator('[data-board-target]').first()).toHaveText('Stall 22 booked');
    await expect(board(page).getByText('20 of 22, newest first')).toBeVisible();
    const box = page.locator('[data-board]');
    // A little above the end, where only the restored place leads back to.
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight - el.clientHeight - 12));
    const left = await box.evaluate((el) => el.scrollTop);
    await board(page).getByRole('button', { name: 'Show all in the list' }).click();
    await expect(viewButton(page)).toHaveAccessibleName('View: List');
    expect([view(page).get('q'), view(page).get('f.status'), view(page).get('sort')]).toEqual(['stall', 'completed', '-updated']);
    await expect(app.items.table().getByTestId('title').first()).toHaveText('Stall 22 booked');
    await expect(app.items.table().locator('tr:focus')).toHaveCount(1);
    await page.goBack();
    await expect(board(page).locator('[data-board-target]:focus')).toHaveCount(1);
    await expect(board(page).getByRole('button', { name: 'Show all in the list' })).toBeInViewport();
    await expect.poll(() => box.evaluate((el) => el.scrollTop)).toBe(left);
  });

  test('the menu of a card follows what the other items say', async ({ page, lif, app }) => {
    const hall = await lif.create('Book the hall', { type: 'feature' });
    await app.goto('/items?view=board');
    const waves = async () => {
      await board(page).getByRole('button', { name: 'Actions for Book the hall' }).click();
      return page.getByRole('menuitem', { name: /Show waves/ });
    };
    await expect(await waves()).toHaveCount(0);
    await page.keyboard.press('Escape');
    await lif.create('Ring the caretaker', { parent: hall });
    await expect(card(page, 'Ring the caretaker')).toBeVisible();
    await expect(await waves()).toBeVisible();
  });

  test('the card of a finished item archives it and the focus stays on the board', async ({ page, lif, app }) => {
    await lif.create('Stack the chairs', { status: 'completed' });
    await lif.create('Sweep the hall', { status: 'completed' });
    await app.goto('/items?view=board');
    await board(page).getByRole('button', { name: 'Actions for Stack the chairs' }).click();
    await expect(page.getByRole('menuitem', { name: 'Unarchive' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
    await expect(card(page, 'Stack the chairs')).toHaveCount(0);
    await expect(board(page).locator('[data-board-target]:focus')).toHaveCount(1);
  });

  test('a narrow window names the columns outside and leads to them; hidden columns and marks say what they are', async ({ page, lif, app }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const hall = await lif.create('Book the hall', { priority: 'high' });
    await lif.create('Stack the chairs', { status: 'completed' });
    await app.goto('/items?view=board');
    const hint = board(page).getByRole('button', { name: 'completed 1 · scrapped 0' });
    await hint.click();
    await expect(card(page, 'Stack the chairs')).toBeInViewport({ ratio: 0.9 });
    await expect(hint).toHaveCount(0);
    const back = board(page).getByRole('button', { name: 'draft 0 · todo 1' });
    await back.click();
    await expect(card(page, 'Book the hall')).toBeInViewport({ ratio: 0.9 });
    await expect(back).toHaveCount(0);

    const mark = board(page).locator(`[data-board-item="${hall}"] [title="high priority"]`);
    await mark.click();
    await expect(drawer(page).getByText('Book the hall', { exact: true })).toBeVisible();

    await app.goto('/items?view=board&hidecol=draft&hidecol=scrapped');
    await page.getByRole('button', { name: '3 of 5 columns' }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: 'draft' })).not.toBeChecked();
  });

  test('a card opens the drawer and gets the focus back; keys of the app act on it; Escape clears the search, then closes', async ({ page, lif, app }) => {
    const stalls = await lif.create('Stalls', { type: 'feature' });
    await lif.create('Book the hall', { parent: stalls });
    await app.goto('/items?view=board');
    await card(page, 'Book the hall').click();
    await expect(drawer(page).getByText('Book the hall', { exact: true })).toBeVisible();
    await expect(card(page, 'Book the hall')).toHaveAttribute('aria-current', 'true');
    await drawer(page).getByRole('button', { name: 'Close' }).click();
    await expect(card(page, 'Book the hall')).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card(page, 'Book the hall')).toBeFocused();

    await (await new ItemToolbarPage(page).openSearch()).fill('hall');
    await expect(card(page, 'Stalls')).toHaveCount(0);
    await card(page, 'Book the hall').click();
    // The drawer takes the focus on opening; focusing the card earlier would lose Escape to it.
    await expect(drawer(page).locator(':focus')).toHaveCount(1);
    await card(page, 'Book the hall').focus();
    await page.keyboard.press('Escape');
    await expect(new ItemToolbarPage(page).search()).toHaveValue('');
    await expect(drawer(page)).toBeVisible();
    await card(page, 'Book the hall').focus();
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();

    await card(page, 'Stalls').focus();
    await page.keyboard.press('Shift+W');
    await expect(viewButton(page)).toHaveAccessibleName('View: Waves');
    expect(view(page).get('scope')).toBe(stalls);
  });

  test('a change by another program moves the card and keeps the focus on it; an archived card hands it on', async ({ page, lif, app }) => {
    const hall = await lif.create('Book the hall');
    await lif.create('Order the chairs');
    await app.goto('/items?view=board');
    await card(page, 'Book the hall').focus();
    lif.update(hall, { status: 'in-progress' });
    await expect(card(page, 'Book the hall')).toHaveAccessibleName(/, in-progress, /);
    await expect(card(page, 'Book the hall')).toBeFocused();
    lif.update(hall, { status: 'completed' });
    await expect(card(page, 'Book the hall')).toHaveAccessibleName(/, completed, /);
    await expect(card(page, 'Book the hall')).toBeFocused();
    lif.run(['archive']);
    await expect(card(page, 'Book the hall')).toHaveCount(0);
    await expect(card(page, 'Order the chairs')).toBeFocused();
  });

  test('a card that moves or goes while its menu is open keeps the focus on the board', async ({ page, lif, app }) => {
    const hall = await lif.create('Book the hall');
    await lif.create('Order the chairs');
    await app.goto('/items?view=board');
    const openMenu = async () => {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible();
    };
    await card(page, 'Book the hall').focus();
    await openMenu();
    lif.update(hall, { status: 'completed' });
    await expect(card(page, 'Book the hall')).toBeFocused();
    await openMenu();
    lif.run(['archive']);
    await expect(card(page, 'Order the chairs')).toBeFocused();
  });

  test('a card that goes while its context menu is open hands the focus on', async ({ page, lif, app }) => {
    const hall = await lif.create('Book the hall');
    await lif.create('Order the chairs');
    await app.goto('/items?view=board');
    await card(page, 'Book the hall').click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    lif.run(['delete', hall, '--force']);
    await expect(card(page, 'Order the chairs')).toBeFocused();
  });

  test('a card far down, opened by its link, is in view and gets the focus back; a larger font keeps cards in view', async ({ page, lif, app }) => {
    writeFiles(lif, Array.from({ length: 60 }, (_, i) => ({ slug: `c${i}`, title: `Card ${String(i).padStart(2, '0')}`, status: 'todo' })));
    const far = await lif.create('Zed stall');
    await app.goto(`/items?view=board&item=${far}`);
    await expect(card(page, 'Zed stall')).toBeInViewport();
    const box = page.locator('[data-board]');
    await box.evaluate((el) => el.scrollTo(0, 0));
    await expect(card(page, 'Zed stall')).not.toBeInViewport();
    await drawer(page).getByRole('button', { name: 'Close' }).click();
    await expect(card(page, 'Zed stall')).toBeFocused();

    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight / 2));
    await page.evaluate(() => (document.documentElement.style.fontSize = '24px'));
    const inView = () =>
      box.evaluate((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return [...el.querySelectorAll('[data-board-item]')].filter((each) => each.getBoundingClientRect().bottom > top && each.getBoundingClientRect().top < bottom).length;
      });
    await expect.poll(inView).toBeGreaterThan(2);
  });

  test('hidden columns live in the address, survive Clear all and a link, and the last one stays', async ({ page, lif, app }) => {
    await lif.create('Book the hall', { status: 'in-progress' });
    await lif.create('Print the poster');
    await app.goto('/items?view=board&q=poster&f.type=task&hidecol=in-progress&hidecol=no-such-status');
    await expect(heads(page)).toHaveText([/^draft 0$/, /^todo 1$/, /^completed 0$/, /^scrapped 0$/]);
    await expect(card(page, 'Print the poster')).toBeVisible();

    await openColumns(page);
    await expect(page.getByRole('menuitemcheckbox', { name: 'in-progress' })).not.toBeChecked();
    for (const name of ['todo', 'draft', 'completed']) await page.getByRole('menuitemcheckbox', { name }).click();
    await expect(page.getByRole('menuitemcheckbox', { name: 'scrapped' })).toHaveAttribute('aria-disabled', 'true');
    await closeColumns(page);
    expect(view(page).getAll('hidecol')).toEqual(['completed', 'draft', 'in-progress', 'no-such-status', 'todo']);
    // The one found card stands in a hidden column.
    await expect(page.getByText('1 card is in hidden columns or lanes.')).toBeVisible();
    await new ItemToolbarPage(page).clearAll().click();
    await expect.poll(() => view(page).get('q')).toBeNull();
    expect(view(page).getAll('hidecol')).toHaveLength(5);
    await page.getByRole('button', { name: 'Show all', exact: true }).click();
    await expect(card(page, 'Book the hall')).toBeVisible();
    expect(view(page).getAll('hidecol')).toEqual([]);
  });

  test('every state without a card says why and leads on', async ({ page, lif, app }) => {
    await app.goto('/items?view=board');
    await expect(page.getByText('No items yet')).toBeVisible();
    await lif.create('Summer fair', { type: 'epic' });
    await expect(page.getByText('The board shows work items. Milestones and epics are lanes.')).toBeVisible();
    await page.getByRole('button', { name: 'Show containers' }).click();
    await expect(card(page, 'Summer fair')).toBeFocused();
    await lif.create('Book the hall');
    await expect(card(page, 'Book the hall')).toBeVisible();
    await (await new ItemToolbarPage(page).openSearch()).fill('lantern');
    await expect(page.getByText('No items found')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(card(page, 'Book the hall')).toBeVisible();
  });

  test('a column of 2,000 cards keeps fewer than 100 cards in the DOM with seven columns, also at its end', async ({ page, lif, app }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    lif.writeItems(2000);
    // Six more columns with cards of their own: the worst case for the count.
    writeFiles(
      lif,
      ['in-progress', 'draft', 'completed', 'scrapped', 'parked', 'waiting'].flatMap((status, c) => Array.from({ length: 30 }, (_, i) => ({ slug: `c${c}i${i}`, title: `Other ${c} ${i}`, status })))
    );
    await lif.waitCount(2180, 60_000);
    await app.goto('/items?view=board');
    await expect(heads(page)).toHaveCount(7);
    const drawn = page.locator('[data-board-item]');
    const column = board(page).getByRole('list', { name: 'todo, 2000 cards' });
    await expect(column.locator('li').first()).toBeVisible();
    expect(await drawn.count()).toBeLessThan(100);
    await page.locator('[data-board]').evaluate((box) => box.scrollTo({ top: box.scrollHeight }));
    await expect(column.locator('li').last()).toHaveAttribute('aria-posinset', '2000');
    await expect(column.locator('li').last()).toBeInViewport();
    expect(await drawn.count()).toBeLessThan(100);
  });
});

test('on a phone a message at the bottom leaves the end of a column in reach', async ({ page, lif, app }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  // Titles long enough that the message takes two rows.
  writeFiles(lif, Array.from({ length: 30 }, (_, i) => ({ slug: `p${i}`, title: `Card ${i} of a long list of things to book for the fair`, status: 'completed' })));
  await app.goto('/items?view=board');
  const strip = page.getByRole('group', { name: 'Status' });
  await expect(strip.getByRole('button', { name: 'completed 30' })).toBeVisible();
  await strip.getByRole('button', { name: 'completed 30' }).click();
  await page.locator('[data-board-item][aria-posinset="1"] [data-board-target]').focus();
  await page.keyboard.press('Control+k');
  // The tallest message: a long title, and two ways below it.
  await page.getByRole('option', { name: /^Archive$/ }).click();
  await expect(page.locator('#messages').getByRole('button', { name: 'Open archive' })).toBeVisible();
  // Asked of the page, not of a trial press: that one would scroll the button clear by itself. Every corner of its box counts.
  for (const name of [/^Show all in the list/, /^Archive all/]) {
    await expect
      .poll(async () => {
        // The room is there a frame after the message.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        return page.getByRole('button', { name }).evaluate((button) => {
          const box = button.getBoundingClientRect();
          return [box.top + 1, box.bottom - 1].every((y) => button.contains(document.elementFromPoint(box.x + box.width / 2, y)));
        });
      }, { message: String(name) })
      .toBe(true);
  }
});

test('on a phone the menu of the shown status is in reach on the first load, also with counts of three figures', async ({ page, lif, app }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  writeFiles(lif, ['draft', 'todo', 'in-progress'].flatMap((status) => Array.from({ length: 101 }, (_, i) => ({ slug: `${status}-${i}`, title: `Card ${i}`, status }))));
  await lif.waitCount(303);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await app.goto('/items?view=board');
    await expect(page.getByRole('button', { name: 'More statuses' })).toBeVisible();
    // How many of its pixels across take a press.
    await expect
      .poll(
        () =>
          page.locator('[data-column-head="in-progress"]').evaluate((button) => {
            const box = button.getBoundingClientRect();
            return Array.from({ length: Math.floor(box.width) }, (_, x) => button.contains(document.elementFromPoint(box.left + x + 0.5, box.top + box.height / 2))).filter(Boolean).length;
          }),
        { message: `${width}` }
      )
      .toBeGreaterThanOrEqual(44);
  }
});
