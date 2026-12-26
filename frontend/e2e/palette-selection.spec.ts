import type { Page } from '@playwright/test';
import { answerBatchOnce } from './bulk';
import { expect, test } from './app';

/** The actions of the command palette on checked rows (beans-8iuc). A phone has no checked rows. */

const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const field = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });

/** A second run half a second after the first, with the pointer at rest, is a double press and runs nothing (the kit). */
async function pick(page: Page, name: string | RegExp) {
  await expect(option(page, name)).toBeVisible();
  await page.waitForTimeout(600);
  await option(page, name).click();
}

test.describe('command palette: checked rows', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 700, 'a phone has no checked rows');

  async function two(lif: { create: (title: string, more?: object) => Promise<string> }, app: any, page: Page) {
    const a = await lif.create('Ana', { status: 'todo' });
    const b = await lif.create('Ben', { status: 'draft' });
    await app.goto('/items');
    await app.bulk.box('Ana').check();
    await app.bulk.box('Ben').check();
    await expect(app.bulk.count()).toHaveText('2 selected');
    await page.keyboard.press('Control+k');
    await expect(field(page)).toBeFocused();
    return [a, b];
  }

  const statuses = async (lif: { graphql: <T>(query: string) => Promise<T> }, ids: string[]) =>
    Promise.all(ids.map(async (id) => (await lif.graphql<{ item: { status: string } }>(`{ item(id: "${id}") { status } }`)).item.status));

  test('acts on all checked rows; a value is one write of the bulk bar with its Undo', async ({ page, lif, app }) => {
    const ids = await two(lif, app, page);
    await expect(palette(page)).toHaveAccessibleDescription(/Acts on 2 selected items/);
    await expect(palette(page).getByRole('group', { name: 'Item' }).getByRole('option')).toHaveText([/^Set status/, /^Set type/, /^Set priority/, /^Move to parent/, /^Edit tags/, /^Archive/, /^Copy/]);
    await option(page, /^Set status/).click();
    await expect(option(page, /^draft/)).toContainText('changes 1 · already 1');
    await pick(page, /^in-progress/);
    await expect(palette(page)).toHaveCount(0);
    await expect(app.bulk.done()).toHaveText('Set status of 2 items to in-progress.');
    await expect.poll(() => statuses(lif, ids)).toEqual(['in-progress', 'in-progress']);
    await app.bulk.undo().click();
    await expect.poll(() => statuses(lif, ids)).toEqual(['todo', 'draft']);
  });

  test('while the form of a checked item holds changes, no row is written', async ({ page, lif, app }) => {
    const a = await lif.create('Ana', { status: 'todo' });
    await lif.create('Ben', { status: 'draft' });
    await app.goto(`/items?item=${a}`);
    await app.bulk.box('Ana').check();
    await app.bulk.box('Ben').check();
    await page.getByRole('dialog', { name: 'Ana' }).getByRole('button', { name: 'Edit' }).click();
    await app.edit.title().fill('Ana typed');
    // With the focus out of the form the checked rows are the target.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toHaveAccessibleDescription(/Acts on 2 selected items.*Save or cancel the changes of the form first\./);
    await expect(palette(page).getByRole('group', { name: 'Item' }).getByRole('option', { disabled: true })).toHaveCount(6);
    await field(page).fill('in-progress');
    await expect(option(page, 'Set status: in-progress')).toHaveAttribute('aria-disabled', 'true');
  });

  test('a refused write shows in the bar; a typed value that changes nothing is off', async ({ page, lif, app }) => {
    const ids = await two(lif, app, page);
    await field(page).fill('normal');
    await expect(option(page, 'Set priority: normal')).toHaveAttribute('aria-disabled', 'true');
    await answerBatchOnce(page, { code: 'VALIDATION_ERROR' }, 'a rule says no');
    await field(page).fill('completed');
    await expect(option(page, 'Set status: completed')).toHaveCount(0);
    await field(page).fill('in-progress');
    await option(page, 'Set status: in-progress').click();
    await expect(palette(page)).toHaveCount(0);
    await expect(app.bulk.problem()).toBeVisible();
    expect(await statuses(lif, ids)).toEqual(['todo', 'draft']);
  });

  test('tags are added to the rows that lack them and removed from those that have them', async ({ page, lif, app }) => {
    const [a, b] = await two(lif, app, page);
    const tags = async (id: string) => (await lif.graphql<{ item: { tags: string[] } }>(`{ item(id: "${id}") { tags } }`)).item.tags;
    await option(page, /^Edit tags/).click();
    await field(page).fill('perf');
    await pick(page, /^Add “perf” as a new tag/);
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    expect([await tags(a!), await tags(b!)]).toEqual([['perf'], ['perf']]);
    await page.keyboard.press('Control+k');
    await option(page, /^Edit tags/).click();
    await expect(option(page, /^perf/)).toHaveAttribute('aria-disabled', 'true');
    await pick(page, /^Remove “perf”/);
    await expect.poll(async () => [await tags(a!), await tags(b!)]).toEqual([[], []]);
  });

  test('a parent is set for all checked rows', async ({ page, lif, app }) => {
    const epic = await lif.create('Hardening', { type: 'epic' });
    const [a, b] = await two(lif, app, page);
    await option(page, /^Move to parent/).click();
    await pick(page, /^Hardening/);
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    const parent = async (id: string) => (await lif.graphql<{ item: { parentId: string | null } }>(`{ item(id: "${id}") { parentId } }`)).item.parentId;
    expect([await parent(a!), await parent(b!)]).toEqual([epic, epic]);
  });

  test('with the focus in the drawer it acts on the drawer item, not on the checked rows', async ({ page, lif, app }) => {
    await lif.create('Ana', { status: 'todo' });
    const c = await lif.create('Cem', { status: 'todo' });
    await app.goto(`/items?item=${c}`);
    await app.bulk.box('Ana').check();
    await page.getByRole('dialog', { name: 'Cem' }).getByRole('heading', { name: 'Cem' }).focus();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toHaveAccessibleDescription(/Acts on.*Cem/);
  });

  test('when the changed rows leave the view, the focus stays in the list', async ({ page, lif, app }) => {
    await lif.create('Cem', { status: 'todo' });
    await lif.create('Ana', { status: 'todo' });
    await lif.create('Ben', { status: 'todo' });
    await app.goto('/items?f.status=todo');
    await app.bulk.box('Ana').check();
    await app.bulk.box('Ben').check();
    await page.keyboard.press('Control+k');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await expect(app.bulk.done()).toHaveText(/\b2 items\b/);
    await expect(app.bulk.box('Ana')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="grid"]'))).toBe(true);
  });

  test('once the checked rows are gone its actions are off; no common parent is said as such', async ({ page, lif, app }) => {
    const ids = [await lif.create('Saga', { type: 'milestone' }), await lif.create('Line', { type: 'milestone' })];
    await app.goto('/items');
    await app.bulk.box('Saga').check();
    await app.bulk.box('Line').check();
    await page.keyboard.press('Control+k');
    await option(page, /^Move to parent/).click();
    await expect(palette(page)).toContainText('No item can hold all checked items.');
    await page.keyboard.press('Escape');
    for (const id of ids) lif.run(['delete', id, '--force']);
    await expect(option(page, /^Nothing is selected any more/)).toBeVisible();
    await field(page).fill('status');
    await expect(option(page, /^Set status$/)).toHaveAttribute('aria-disabled', 'true');
  });

  test('says that other actions work on one item; typing one never leads elsewhere on Enter', async ({ page, lif, app }) => {
    await two(lif, app, page);
    await expect(palette(page)).toContainText('Other actions work on one item at a time.');
    for (const name of ['delete', 'complete', 'scrap', 'copy id']) {
      await field(page).fill(name);
      await expect(palette(page).getByRole('option', { name: new RegExp(`^${name}(?! and)`, 'i') })).toHaveAccessibleDescription('Works on one item at a time.');
      await page.keyboard.press('Enter');
      await expect(palette(page)).toBeVisible();
      await expect(page).toHaveURL(/\/items/);
    }
  });

  for (const how of ['is late', 'does not load'] as const) {
    test(`checked rows are what it acts on when the bar's code ${how}`, async ({ page, lif, app }) => {
      await lif.create('Ana', { status: 'todo' });
      await lif.create('Ben', { status: 'todo' });
      let release = () => {};
      const wait = new Promise<void>((resolve) => (release = resolve));
      await page.route(/bulk-bar[^/]*\.js/, async (route) => {
        if (how === 'does not load') return route.abort();
        await wait;
        await route.fallback();
      });
      await app.goto('/items');
      await app.bulk.box('Ana').check();
      await app.bulk.box('Ben').check();
      await page.keyboard.press('Control+k');
      await expect(palette(page)).toHaveAccessibleDescription(/Acts on 2 selected items.*The tools for checked rows are not loaded\./);
      await expect(option(page, /^Set status/)).toHaveAttribute('aria-disabled', 'true');
      await field(page).fill('delete');
      await expect(option(page, /^Delete/)).toHaveAccessibleDescription('Works on one item at a time.');
      release();
      await field(page).fill('');
      if (how === 'is late') await expect(option(page, /^Set status/)).not.toHaveAttribute('aria-disabled', 'true');
    });
  }
});
