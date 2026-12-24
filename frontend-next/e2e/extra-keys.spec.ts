import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { holdFeed, type App } from './pages';
import { test, expect } from './app';

// Extra keys in the drawer (beans-lnif): the read view shows them, the edit form sets, adds and removes them as drafts, and the one Save
// of the form writes them. The server has the rules for names and values.

type Lif = {
  lifPath: string;
  create: (title: string, opts?: { extra?: Record<string, string> }) => Promise<string>;
  run: (args: string[]) => string;
  graphql: <T>(query: string) => Promise<T>;
};

/** The stored extra keys, with their kinds. */
const stored = (lif: Lif, id: string) => {
  const shown: { extra?: Record<string, unknown> } = JSON.parse(lif.run(['show', id, '--json']));
  return shown.extra ?? {};
};

/** An item with a number, a yes/no, a list in a map and two texts: what `--set` cannot write goes into the file. */
async function seed(lif: Lif, title: string) {
  const id = await lif.create(title, { extra: { goal: 'fast', owner: 'ada' } });
  const file = join(lif.lifPath, readdirSync(lif.lifPath).find((name) => name.startsWith(`${id}--`))!);
  writeFileSync(file, readFileSync(file, 'utf-8').replace('\n---\n', '\nretries: 3\ndone: false\nlinks:\n  docs: handbook\n  tickets:\n    - T-12\n---\n'));
  await expect.poll(async () => (await lif.graphql<{ item: { extra: Record<string, unknown> } }>(`{ item(id: "${id}") { extra } }`)).item.extra.retries).toBe(3);
  return id;
}

async function open(app: App, id: string) {
  await app.goto(`/items?item=${id}`);
  await app.edit.pencil().click();
  await expect(box(app, 'goal')).toBeVisible();
}

const form = (app: App) => app.edit.form();
const box = (app: App, key: string) => form(app).getByRole('textbox', { name: key, exact: true });
const rows = (app: App) => form(app).getByTestId('extra-row');
const row = (app: App, key: string) => form(app).locator(`[data-row="${key}"]`);
const remove = (app: App, key: string) => form(app).getByRole('button', { name: `Remove key ${key}`, exact: true });
const addKey = (app: App) => form(app).getByRole('button', { name: 'Add key', exact: true });
const keyName = (page: Page) => page.getByRole('combobox', { name: 'Add a key' });
const stateLine = (app: App) => form(app).getByRole('status');

test.describe('extra keys', () => {
  test('the read view shows the keys by name, a map as lines and no control; the form has the same order, under Parent', async ({ lif, app, viewport }) => {
    const id = await seed(lif, 'Shown keys');
    await app.goto(`/items?item=${id}`);
    const drawer = app.items.drawer();
    await expect(drawer.getByTestId('extra-key')).toHaveText(['done', 'goal', 'links', 'owner', 'retries']);
    await expect(drawer.getByTestId('extra').nth(2)).toContainText('docs: handbook');
    await expect(drawer.getByTestId('extra').nth(2)).toContainText('- T-12');
    await expect(drawer.getByRole('button', { name: /^(Add|Remove|Keep) key/ })).toHaveCount(0);

    await app.edit.pencil().click();
    await expect(rows(app)).toHaveCount(5);
    expect(await rows(app).evaluateAll((all) => all.map((element) => element.getAttribute('data-row')))).toEqual(['done', 'goal', 'links', 'owner', 'retries']);
    await expect(box(app, 'retries')).toHaveValue('3');
    await expect(box(app, 'links')).toHaveCount(0);
    await expect(row(app, 'links')).toContainText('tickets:');
    await expect(row(app, 'links')).toContainText('Lists and nested values are edited in the file.');
    await expect(addKey(app)).toBeVisible();

    const parent = (await form(app).getByTestId('parent-field').boundingBox())!;
    const first = (await rows(app).first().boundingBox())!;
    const description = (await form(app).getByText('Description', { exact: true }).boundingBox())!;
    expect(first.y).toBeGreaterThan(parent.y);
    if (viewport!.width >= SIZES.tablet.width) expect(first.x).toBeGreaterThan(description.x + 300);
    else expect(description.y).toBeGreaterThan(first.y);
  });

  test('one Save writes two changed keys, a removed one and the title in one write; the others stay, a number still a number', async ({ page, lif, app }) => {
    const id = await seed(lif, 'One write');
    const writes: string[] = [];
    page.on('request', (request) => {
      const data = request.postData() ?? '';
      if (data.includes('mutation UpdateItem')) writes.push(data);
    });
    await open(app, id);
    await app.edit.title().fill('One write, saved');
    await box(app, 'goal').press('End');
    await box(app, 'goal').press('Enter'); // a line break, not a Save
    await box(app, 'goal').pressSequentially('and small');
    await box(app, 'done').fill('true');
    await expect(row(app, 'done')).toContainText('Saved as text.');
    await remove(app, 'owner').click();
    await expect(row(app, 'owner')).toContainText('Removed when you save.');
    await expect(stateLine(app)).toHaveText('Not saved');
    await app.edit.save().click();
    await expect(form(app)).toBeHidden();

    expect(writes).toHaveLength(1);
    expect(stored(lif, id)).toEqual({ done: 'true', goal: 'fast\nand small', retries: 3, links: { docs: 'handbook', tickets: ['T-12'] } });
    await expect(app.items.drawer().getByTestId('extra-key')).toHaveText(['done', 'goal', 'links', 'retries']);
  });

  test('a value set back to the stored one is no change; Undo brings back the typed value of a removed key', async ({ lif, app }) => {
    const id = await seed(lif, 'Back again');
    await open(app, id);
    await box(app, 'retries').fill('4');
    await expect(stateLine(app)).toHaveText('Not saved');
    await box(app, 'retries').fill('3');
    await expect(stateLine(app)).toHaveText('No changes');
    await box(app, 'goal').fill('typed');
    await remove(app, 'goal').click();
    await form(app).getByRole('button', { name: 'Keep key goal' }).click();
    await expect(box(app, 'goal')).toHaveValue('typed');
    await expect(box(app, 'goal')).toBeFocused();
  });

  test('after Mod+S the form keeps the saved values, and they are what a later change is measured against', async ({ page, lif, app }) => {
    const id = await seed(lif, 'Saved and on');
    await open(app, id);
    await box(app, 'goal').fill('quick');
    await remove(app, 'owner').click();
    await page.keyboard.press('ControlOrMeta+s');
    await expect(stateLine(app)).toHaveText('Saved');
    await expect(box(app, 'goal')).toHaveValue('quick');
    await expect(row(app, 'owner')).toHaveCount(0);
    await box(app, 'goal').fill('fast');
    await expect(stateLine(app)).toHaveText('Not saved');
    await box(app, 'goal').fill('quick');
    await expect(stateLine(app)).toHaveText('No changes');
    expect(stored(lif, id)).not.toHaveProperty('owner');
  });

  test('"Add key" lists the keys in use the item lacks, filters them and creates a new one; without a value it is not saved', async ({ page, lif, app }) => {
    await lif.create('Elsewhere', { extra: { sprint: '1', area: 'ui' } });
    await lif.create('Elsewhere too', { extra: { sprint: '2' } });
    const id = await seed(lif, 'Adds keys');
    await open(app, id);
    await addKey(app).click();
    await expect(app.edit.option(/./)).toHaveText(['sprintused on 2 items', 'areaused on 1 item']);
    await keyName(page).fill('PRI');
    await expect(app.edit.option(/./)).toHaveText(['sprintused on 2 items', 'Create key PRI']);
    await keyName(page).fill('goal');
    await expect(page.getByText('This item already has the key goal.')).toBeVisible();
    await keyName(page).fill('due date');
    await expect(page.getByText('Letters, digits, "_" and "-" are allowed.')).toBeVisible();
    await expect(app.edit.option(/./)).toHaveCount(0);
    await keyName(page).fill('sprint');
    await app.edit.option(/^sprint/).click();
    await expect(box(app, 'sprint')).toBeFocused();
    await expect(row(app, 'sprint')).toContainText('A key without a value is not saved.');

    await addKey(app).click();
    await keyName(page).fill('due-date');
    await app.edit.option('Create key due-date').click();
    await expect(box(app, 'due-date')).toBeFocused();
    await box(app, 'due-date').fill('friday');
    await addKey(app).click();
    await keyName(page).fill('dropped');
    await app.edit.option('Create key dropped').click();
    await remove(app, 'dropped').click();
    await expect(row(app, 'dropped')).toHaveCount(0);
    await expect(addKey(app)).toBeFocused();

    await app.edit.save().click();
    await expect(form(app)).toBeHidden();
    const after = stored(lif, id);
    expect(after['due-date']).toBe('friday');
    expect(after).not.toHaveProperty('sprint');
    expect(after).not.toHaveProperty('dropped');
  });

  test('a name the server refuses: its message shows at the top and every row stays', async ({ page, lif, app }) => {
    const id = await seed(lif, 'Refused name');
    await open(app, id);
    await box(app, 'goal').fill('typed');
    await addKey(app).click();
    await keyName(page).fill('status');
    await app.edit.option('Create key status').click();
    await box(app, 'status').fill('mine');
    await app.edit.save().click();
    await expect(form(app).getByRole('alert')).toContainText('invalid extra key "status": it is a reserved front matter field');
    await expect(box(app, 'status')).toHaveValue('mine');
    await expect(box(app, 'goal')).toHaveValue('typed');
    expect(stored(lif, id).goal).toBe('fast');
  });

  test('a change on disk: one banner, and Show differences lists each changed key with the value on disk and yours', async ({ lif, app }) => {
    const id = await seed(lif, 'Changed on disk');
    await open(app, id);
    await box(app, 'goal').fill('mine');
    await remove(app, 'owner').click();
    lif.run(['update', id, '--set', 'goal=theirs', '--unset', 'retries']);
    await expect(app.edit.banner()).toHaveCount(1);
    await expect(box(app, 'goal')).toHaveValue('mine');
    await expect(box(app, 'goal')).toHaveAttribute('aria-disabled', 'true');
    await expect(remove(app, 'goal')).toBeDisabled();
    await app.edit.bannerButton('Show differences').click();
    await expect(app.edit.differences().filter({ hasText: 'goal' })).toContainText(/theirs.*mine/s);
    await expect(app.edit.differences().filter({ hasText: 'owner' })).toContainText(/ada.*Removed/s);
    await app.edit.bannerButton('Keep mine').click();
    await expect(form(app)).toBeHidden();
    expect(stored(lif, id)).toMatchObject({ goal: 'mine' });
    expect(stored(lif, id)).not.toHaveProperty('owner');
    expect(stored(lif, id)).not.toHaveProperty('retries');
  });

  test('while the connection is not live the keys are off and keep what was typed', async ({ page, lif, app }) => {
    const id = await seed(lif, 'Not live');
    const feed = await holdFeed(page);
    await open(app, id);
    await box(app, 'goal').fill('typed');
    await lif.stopServer();
    await expect(box(app, 'goal')).toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
    await expect(remove(app, 'goal')).toBeDisabled();
    await expect(addKey(app)).toBeDisabled();
    await expect(box(app, 'goal')).toHaveValue('typed');
    feed.release();
  });
});
