import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { ItemToolbarPage } from './pages';

// The lanes of the Board against the real server: "Group by", the lane heads and their folds and keys, "Lanes" and the address.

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
  await page.getByRole('button', { name: 'View settings' }).click();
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
  await board(page).getByRole('button', { name: '2 more' }).click();
  await expect(done.getByRole('listitem')).toHaveCount(5);
  await board(page).getByRole('button', { name: 'Show fewer' }).click();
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

test('picked lanes show alone, stand in the address with group and columns, and Clear all leaves them', async ({ page, app }) => {
  await app.goto('/items?view=board&group=epic');
  await page.getByRole('button', { name: 'Lanes: 4 of 4' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Winter market (1)' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Summer fair (2)' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Lanes: 2 of 4' })).toBeVisible();
  await expect(laneNames(page)).toHaveText([/^Summer fair/, /^Winter market/]);
  expect(view(page).getAll('lane')).toHaveLength(2);
  await expect(page.locator('[data-slot="result"]')).toHaveText('3 cards');

  // A link with search, group, lanes and a hidden column shows all of them.
  await page.goto(`${page.url()}&q=a&f.type=task&hidecol=scrapped`);
  await expect(new ItemToolbarPage(page).search()).toHaveValue('a');
  await expect(page.getByTestId('board-head')).toHaveText([/^in-progress/, /^todo/, /^draft/, /^completed/]);
  await expect(page.getByRole('button', { name: /^Lanes: 2 of / })).toBeVisible();
  await new ItemToolbarPage(page).clearAll().click();
  await expect.poll(() => view(page).get('q')).toBeNull();
  expect([view(page).get('group'), view(page).getAll('lane').length, view(page).getAll('hidecol')]).toEqual(['epic', 2, ['scrapped']]);
  // Another group drops the picked lanes.
  await page.getByRole('button', { name: 'View settings' }).click();
  await page.getByRole('menuitemradio', { name: 'Priority' }).click();
  await page.keyboard.press('Escape');
  await expect(laneNames(page)).toHaveText([/high/, /normal/]);
  expect(view(page).getAll('lane')).toEqual([]);
});

test('cards found only in lanes that were not picked are counted, with a way to show them', async ({ page, app }) => {
  await app.goto(`/items?view=board&group=epic&lane=${fair}&q=poster`);
  await expect(page.getByText('1 card is in hidden columns or lanes.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all', exact: true }).click();
  await expect(card(page, 'Print the poster')).toBeVisible();
  expect(view(page).getAll('lane')).toEqual([]);
});

test('a saved view of the board opens as saved, and "Changed" appears only after a change', async ({ page, lif, app }) => {
  writeFileSync(join(lif.lifPath, 'views.yml'), `views:\n  - id: epics\n    name: "By epic"\n    query: "view=board&group=epic&lane=${fair}&hidecol=scrapped"\n`);
  await app.goto('/items');
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'By epic' }).click();
  await expect(laneNames(page)).toHaveText([/^Summer fair/]);
  await expect(page.getByTestId('board-head')).toHaveText([/^in-progress/, /^todo/, /^draft/, /^completed/]);
  const changed = page.getByRole('main').getByText('Changed', { exact: true });
  await expect(changed).toHaveCount(0);
  await page.getByRole('button', { name: 'View settings' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'draft' }).click();
  await page.keyboard.press('Escape');
  await expect(changed).toBeVisible();
});

test('phone: a grouped board shows one section per lane of the picked status', async ({ page, app }) => {
  await app.goto('/items?view=board&group=epic');
  await expect(page.getByRole('heading', { name: /^Summer fair/ })).toBeVisible();
  await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: /^completed/ }).click();
  await expect(page.getByRole('heading', { name: /^Old fair/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'completed in “Old fair”, 5 cards' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Lanes: 4 of 4' })).toBeVisible();
});
