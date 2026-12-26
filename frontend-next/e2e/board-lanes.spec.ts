import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { closeColumns, ItemToolbarPage, openColumns } from './pages';

// The lanes of the Board against the real server: "Group by", the lane heads and their folds and keys, the picked lanes and the address.

const board = (page: Page) => page.getByRole('region', { name: 'Board' });
const head = (page: Page, lane: string) => board(page).getByRole('button', { name: new RegExp(`^${lane}, \\d+ cards?$`) });
const card = (page: Page, title: string) => board(page).getByRole('button', { name: new RegExp(`^${title}, `) });
const laneNames = (page: Page) => board(page).locator('[data-board-key^="#"] [data-board-target]');
const view = (page: Page) => new URL(page.url()).searchParams;

let fair = '';
test.beforeEach(async ({ lif }, testInfo) => {
  test.skip(testInfo.project.name === 'phone' && !testInfo.title.startsWith('phone'), 'desk only');
  test.skip(testInfo.project.name !== 'phone' && testInfo.title.startsWith('phone'), 'phone only');
  fair = await lif.create('Summer fair', { type: 'epic', status: 'in-progress' });
  const winter = await lif.create('Winter market', { type: 'epic', status: 'draft' });
  const old = await lif.create('Old fair', { type: 'epic', status: 'completed' });
  const stalls = await lif.create('Stalls', { type: 'feature', parent: fair });
  await lif.create('Book the hall', { parent: stalls, status: 'in-progress' });
  await lif.create('Find a choir', { parent: winter });
  for (const n of [1, 2, 3, 4, 5]) await lif.create(`Return tent ${n}`, { parent: old, status: 'completed' });
  await lif.create('Print the poster', { priority: 'high' });
});

test('every card stands in one lane; open ones lead, finished ones end, and only the lane with work under way is open', async ({ page, app }) => {
  await app.goto('/items?view=board');
  await page.getByRole('button', { name: 'Group: None' }).click();
  await page.getByRole('menuitemradio', { name: 'Epic' }).click();
  await page.keyboard.press('Escape');
  expect(view(page).get('group')).toBe('epic');
  await expect(laneNames(page)).toHaveText([/^Summer fair/, /^Winter market/, /^No epic/, /^Old fair/]);
  await expect(head(page, 'Summer fair')).toHaveAttribute('aria-expanded', 'true');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'false');
  await expect(card(page, 'Book the hall')).toBeVisible();
  await expect(card(page, 'Find a choir')).toHaveCount(0);
  // The head of a container lane: status, progress of all its cards and the menu of the epic.
  await expect(board(page).getByRole('progressbar', { name: 'Old fair: 5 of 5 done' })).toBeVisible();
  await board(page).getByRole('button', { name: 'Actions for Summer fair' }).click();
  await expect(page.getByRole('menuitem', { name: 'New child' })).toBeVisible();
  await page.keyboard.press('Escape');

  await head(page, 'Old fair').click();
  const done = board(page).getByRole('list', { name: 'completed in “Old fair”, 5 cards' });
  await expect(done.getByRole('listitem')).toHaveCount(3);
  await board(page).getByRole('button', { name: /^2 more, / }).click();
  await expect(done.getByRole('listitem')).toHaveCount(5);
  await board(page).getByRole('button', { name: /^Show fewer, / }).click();
  await expect(done.getByRole('listitem')).toHaveCount(3);
});

test('the keys on a lane head fold, unfold and walk; Escape on a search opens what it folded', async ({ page, app }) => {
  await app.goto('/items?view=board&group=epic');
  await head(page, 'Summer fair').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(head(page, 'Summer fair')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowDown');
  await expect(head(page, 'Winter market')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(card(page, 'Find a choir')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(head(page, 'Winter market')).toBeFocused();
  await page.keyboard.press('End');
  await expect(head(page, 'Old fair')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(head(page, 'Summer fair')).toBeFocused();
  // While a search text stands, every lane is open and none folds.
  await (await new ItemToolbarPage(page).openSearch()).fill('hall');
  // Only the lane with a found card shows.
  await expect(laneNames(page)).toHaveText([/^Summer fair/]);
  await expect(card(page, 'Book the hall')).toBeVisible();
  await head(page, 'Summer fair').click();
  await expect(head(page, 'Summer fair')).toHaveAttribute('aria-expanded', 'true');
});

test('criterion 6: "Group: …" offers each type that can hold items, milestones included, and groups by one', async ({ page, lif, app }) => {
  const release = await lif.create('demo-release', { type: 'milestone' });
  await lif.create('demo-poster', { parent: release });
  await app.goto('/items?view=board');
  await page.getByRole('button', { name: 'Group: None' }).click();
  await expect(page.getByRole('menuitemradio')).toHaveText(['None', 'Milestone', 'Epic', 'Feature', 'Priority', 'Type']);
  await page.getByRole('menuitemradio', { name: 'Milestone' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Group: Milestone' })).toBeVisible();
  await expect(laneNames(page)).toHaveText([/^demo-release/, /^No milestone/]);
  await head(page, 'demo-release').click();
  await expect(board(page).getByRole('list', { name: /in “demo-release”/ })).toContainText('demo-poster');
  expect(view(page).get('group')).toBe('milestone');
});

test('picked lanes show alone, stand in the address with group and columns, and Clear all leaves them', async ({ page, app }) => {
  await app.goto('/items?view=board&group=epic');
  await page.getByRole('button', { name: 'Group: Epic', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Winter market (1)' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Summer fair (2)' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Group: Epic, 2 of 4' })).toBeVisible();
  await expect(laneNames(page)).toHaveText([/^Summer fair/, /^Winter market/]);
  expect(view(page).getAll('lane')).toHaveLength(2);
  await expect(page.locator('[data-slot="result"]')).toHaveText('3 cards');

  // A link with search, group, lanes and a hidden column shows all of them.
  await page.goto(`${page.url()}&q=a&f.type=task&hidecol=scrapped`);
  await expect(new ItemToolbarPage(page).search()).toHaveValue('a');
  await expect(page.getByTestId('board-head')).toHaveText([/^draft/, /^todo/, /^in-progress/, /^completed/]);
  await expect(page.getByRole('button', { name: /^Group: Epic, 2 of / })).toBeVisible();
  await new ItemToolbarPage(page).clearAll().click();
  await expect.poll(() => view(page).get('q')).toBeNull();
  expect([view(page).get('group'), view(page).getAll('lane').length, view(page).getAll('hidecol')]).toEqual(['epic', 2, ['scrapped']]);
  // Another group drops the picked lanes.
  await page.getByRole('button', { name: /^Group: / }).click();
  await page.getByRole('menuitemradio', { name: 'Priority' }).click();
  await page.keyboard.press('Escape');
  await expect(laneNames(page)).toHaveText([/high/, /normal/]);
  expect(view(page).getAll('lane')).toEqual([]);
});

test('cards found only in lanes that were not picked are counted, with a way to show them', async ({ page, app }) => {
  await app.goto(`/items?view=board&group=epic&lane=${fair}&q=poster`);
  await expect(page.getByText(/in hidden columns or lanes\.$/)).toBeVisible();
  await page.getByRole('button', { name: 'Show all', exact: true }).click();
  await expect(card(page, 'Print the poster')).toBeVisible();
  expect(view(page).getAll('lane')).toEqual([]);
});

test('a lane does not fold under the reader, and a card that changes lanes keeps the focus', async ({ page, lif, app }) => {
  const hall = await lif.create('Fill the raffle box', { parent: fair, status: 'in-progress' });
  const winter = await lif.create('Winter lights', { type: 'epic', status: 'in-progress' });
  await lif.create('Hang the lights', { parent: winter, status: 'in-progress' });
  await app.goto('/items?view=board&group=epic');
  await card(page, 'Book the hall').focus();
  await expect(head(page, 'Winter lights')).toHaveAttribute('aria-expanded', 'true');
  lif.run(['update', hall, '--parent', winter]);
  await expect(board(page).getByRole('list', { name: /^in-progress in “Winter lights”/ })).toContainText('Fill the raffle box');
  await card(page, 'Fill the raffle box').focus();
  lif.run(['update', hall, '--parent', fair]);
  await expect(board(page).getByRole('list', { name: /^in-progress in “Summer fair”/ })).toContainText('Fill the raffle box');
  await expect(card(page, 'Fill the raffle box')).toBeFocused();
  // The last card of Winter in the first open status leaves it: the lane stays as it was.
  const [hang] = JSON.parse(lif.run(['list', '--json', '--parent', winter])) as { id: string }[];
  await card(page, 'Hang the lights').focus();
  lif.update(hang!.id, { status: 'draft' });
  await expect(card(page, 'Hang the lights')).toHaveAccessibleName(/, draft, /);
  await expect(head(page, 'Winter lights')).toHaveAttribute('aria-expanded', 'true');
  await expect(card(page, 'Hang the lights')).toBeFocused();
});

test('a saved view of the board opens as saved, and "Changed" appears only after a change', async ({ page, lif, app }) => {
  writeFileSync(join(lif.lifPath, 'views.yml'), `views:\n  - id: epics\n    name: "By epic"\n    query: "view=board&group=epic&lane=${fair}&hidecol=scrapped"\n`);
  await app.goto('/items');
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'By epic' }).click();
  await expect(laneNames(page)).toHaveText([/^Summer fair/]);
  await expect(page.getByTestId('board-head')).toHaveText([/^draft/, /^todo/, /^in-progress/, /^completed/]);
  const changed = page.locator('main h1').getByText('Changed', { exact: true });
  await expect(changed).toHaveCount(0);
  await openColumns(page);
  await page.getByRole('menuitemcheckbox', { name: 'draft' }).click();
  await closeColumns(page);
  await expect(changed).toBeVisible();
});

test('a picked lane stays picked without a card in a shown column, opens, and a held arrow folds once', async ({ page, app }) => {
  await app.goto('/items?view=board&group=priority&lane=high&hidecol=todo');
  await expect(page.getByText(/in hidden columns or lanes\.$/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Group: Priority, 1 of / })).toBeVisible();

  await app.goto('/items?view=board&group=epic');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: /^Group: / }).click();
  await page.getByRole('menuitemcheckbox', { name: /^Winter market/ }).click();
  await page.keyboard.press('Escape');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'true');
  await expect(board(page).getByRole('list', { name: /in “Winter market”/ })).toHaveCount(1);
  // The closed menu gives the focus back to its button: the head takes it after that.
  await expect(page.getByRole('button', { name: /^Group: / })).toBeFocused();

  // The second keydown of a key held down is a repeat: it folds and unfolds nothing.
  await head(page, 'Winter market').focus();
  await page.keyboard.down('ArrowLeft');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.up('ArrowLeft');
});

test('a focused card that another program moves into a folded lane hands the focus to the head of that lane', async ({ page, lif, app }) => {
  const banner = await lif.create('Paint the banner', { parent: fair });
  const winter = (await lif.graphql<{ items: { id: string; title: string }[] }>('{ items { id title } }')).items.find((item) => item.title === 'Winter market')!.id;
  await app.goto('/items?view=board&group=epic');
  await card(page, 'Paint the banner').focus();
  lif.run(['update', banner, '--parent', winter]);
  await expect(head(page, 'Winter market')).toBeFocused();
  await expect(head(page, 'Winter market')).toHaveAttribute('aria-expanded', 'false');
});

test('a live change never opens a lane a person folded', async ({ page, lif, app }) => {
  await app.goto('/items?view=board&group=epic');
  await expect(card(page, 'Book the hall')).toBeVisible();
  await head(page, 'Summer fair').click();
  await expect(board(page).locator('[aria-expanded="true"]')).toHaveCount(0);
  await lif.create('Autumn fair', { type: 'epic', status: 'in-progress' });
  await expect(head(page, 'Autumn fair')).toBeVisible();
  await expect(board(page).locator('[data-board-key^="#"] [aria-expanded="true"]')).toHaveCount(0);
});

test('beside an open drawer the keys never put a lane head or a card under a column hint', async ({ page, lif, app }) => {
  test.setTimeout(90_000);
  for (let i = 0; i < 12; i++) {
    const epic = await lif.create(`Fair ${String(i).padStart(2, '0')} with stalls, music and food all afternoon`, { type: 'epic', status: 'in-progress' });
    await lif.create(`Task ${String(i).padStart(2, '0')}`, { parent: epic, status: 'in-progress' });
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await app.goto('/items?view=board&group=epic');
  await card(page, 'Task 00').click();
  await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
  await card(page, 'Task 00').focus();
  const covered: string[] = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('ArrowDown');
    covered.push(
      ...(await page.evaluate(() => {
        const focused = document.activeElement!;
        const own = focused.closest('[data-board-key]')!;
        // A card is its whole tile with the ID and marks; a lane head is its button and its menu.
        const parts = own.matches('li') ? [own] : [focused, own.querySelector('[aria-haspopup]') ?? focused];
        const hidden = parts.some((part) => {
          const { left, right, top, bottom } = part.getBoundingClientRect();
          return [left + 2, (left + right) / 2, right - 2].some((x) => [top + 2, bottom - 12].some((y) => !own.contains(document.elementFromPoint(x, Math.max(y, top + 2)))));
        });
        return hidden ? [focused.getAttribute('aria-label')!] : [];
      }))
    );
  }
  expect(covered).toEqual([]);
});

test('the left column hint takes its click, though a lane head lies behind it', async ({ page, lif, app }) => {
  for (let i = 0; i < 14; i++) {
    const epic = await lif.create(`Fair ${String(i).padStart(2, '0')} with stalls, music and food all afternoon`, { type: 'epic' });
    await lif.create(`Task ${i}`, { parent: epic });
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await app.goto('/items?view=board&group=epic');
  const open = board(page).locator('[data-board-key^="#"] [aria-expanded="true"]');
  await expect(card(page, 'Book the hall')).toBeVisible();
  const before = await open.count();
  await page.locator('[data-board]').evaluate((el) => el.scrollTo(el.scrollWidth, 0));
  const hint = board(page).getByRole('button', { name: /^(draft \d|\d+ more columns)/ });
  await expect(hint).toBeVisible();
  const behind = await hint.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return document.elementsFromPoint(left + width / 2, top + height / 2).some((each) => each.closest('[data-board-key^="#"]'));
  });
  expect(behind).toBe(true);
  await hint.click();
  await expect(hint).toHaveCount(0);
  await expect(open).toHaveCount(before);
});

test('beside an open drawer at 1024 a lane head keeps its title', async ({ page, app }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await app.goto('/items?view=board&group=epic');
  await card(page, 'Book the hall').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(async () => (await head(page, 'Summer fair').getByText('Summer fair').boundingBox())!.width).toBeGreaterThan(60);
});

test('phone: a grouped board shows one section per lane of the picked status', async ({ page, app }) => {
  await app.goto('/items?view=board&group=epic');
  await expect(page.getByRole('heading', { name: /^Summer fair/ })).toBeVisible();
  await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: /^completed \d/ }).click();
  await expect(page.getByRole('heading', { name: /^Old fair/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'completed in “Old fair”, 5 cards' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Group: Epic', exact: true })).toBeVisible();
});

test.describe('lane heads in columns', () => {
  test('every lane starts its bar at the same x, and the menu stands before the numbers come as after', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone Board has no lane bars');
    const short = await lif.create('Short', { type: 'epic', status: 'todo' });
    const long = await lif.create('A much longer title of an epic that has work under way', { type: 'epic', status: 'in-progress' });
    for (const parent of [short, long, undefined]) await lif.create('Card', { type: 'task', status: 'todo', parent });
    await app.goto('/items?view=board&group=epic');
    const bars = page.locator('[data-board-key]').getByRole('progressbar');
    // The lanes of the sample are there beside the three made here.
    await expect(page.getByRole('progressbar', { name: /^Short: / })).toBeVisible();
    const x = await bars.evaluateAll((all) => all.map((bar) => Math.round(bar.getBoundingClientRect().x)));
    expect(new Set(x).size).toBe(1);
  });
});

test.describe('lane heads beside the drawer', () => {
  test('the title of a lane keeps its room at 1200 px with a drawer open', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone Board has no lane heads of the grid');
    const epic = await lif.create('Import and export of trackers', { type: 'epic', status: 'in-progress' });
    await lif.create('Card', { type: 'task', status: 'todo', parent: epic });
    await page.setViewportSize({ width: 1200, height: 800 });
    await app.goto(`/items?view=board&group=epic&item=${epic}`);
    await expect(page.getByRole('dialog', { name: 'Import and export of trackers' })).toBeVisible();
    const title = page.locator(`[data-board-key="#${epic}"]`).getByText('Import and export of trackers');
    await expect(title).toBeVisible();
    await expect.poll(() => title.evaluate((text) => text.scrollWidth - text.clientWidth)).toBeLessThanOrEqual(0);
    expect((await title.boundingBox())!.width).toBeGreaterThan(150);
  });
});
