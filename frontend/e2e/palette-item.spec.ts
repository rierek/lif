import type { Page } from '@playwright/test';
import { expect, test } from './app';

/** The actions of the command palette on one item (beans-hfyr). */

const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const field = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });
const group = (page: Page) => palette(page).getByRole('group', { name: 'Item' });
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/**
 * Clicks a row of a step, as a person does: a second run half a second after the first, with the pointer at rest, is a double press
 * and runs nothing (the kit).
 */
async function pick(page: Page, name: string | RegExp) {
  await expect(option(page, name)).toBeVisible();
  await page.waitForTimeout(600);
  await option(page, name).click();
}

async function escape(page: Page) {
  await page.keyboard.press('Escape');
  await expect(palette(page)).toHaveCount(0);
}

/** Opens the palette with the keyboard while the focus is on the row of `title`. */
async function openOnRow(page: Page, title: string) {
  const row = page.getByRole('row', { name: new RegExp(title) });
  await expect(row).toBeVisible();
  await row.focus();
  await page.keyboard.press('Control+k');
  await expect(field(page)).toBeFocused();
  return row;
}

/** Answers every `UpdateItem` of the page with `answer`; returns how many there were. */
async function answerWrites(page: Page, answer: 'refuse' | 'conflict-once' | 'no-answer') {
  const seen = { writes: 0 };
  await page.route(
    (url) => url.pathname.endsWith('/graphql'),
    async (route) => {
      if (!route.request().postData()?.includes('mutation UpdateItem(')) return route.fallback();
      seen.writes++;
      if (answer === 'no-answer') return route.abort();
      if (answer === 'conflict-once' && seen.writes > 1) return route.continue();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: null, errors: [{ message: 'a rule says no', extensions: { code: answer === 'refuse' ? 'VALIDATION_ERROR' : 'CONFLICT' } }] })
      });
    }
  );
  return seen;
}

test.describe('command palette: one item', () => {
  test('"Acts on" names the item of the row, of the drawer, or says that there is none', async ({ page, lif, app }, info) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(group(page).getByRole('option')).toHaveText([info.project.name === 'phone' ? 'Open an item to act on it.' : 'Open an item or put the focus on a row to act on it.']);
    await field(page).fill('delete');
    await expect(option(page, /^Delete/)).toHaveAccessibleDescription(info.project.name === 'phone' ? 'Open an item to act on it.' : 'Open an item or put the focus on a row first.');
    await escape(page);

    await openOnRow(page, 'Alpha');
    const acts = palette(page);
    await expect(acts).toHaveAccessibleDescription(new RegExp(info.project.name === 'phone' ? 'Acts on.*todo.*Alpha' : `Acts on.*todo.*Alpha.*${id}`));
    await expect(group(page).getByRole('option')).toHaveText([
      /^Show only the items below this one/, /^Show waves/, /^Set status/, /^Set type/, /^Set priority/, /^Move to parent/, /^Edit tags/, /^Edite$/, /^Complete/, /^Scrap/, /^Copyy$/, /^Copy ID/, /^Archive/, /^Delete/
    ]);
    await expect(option(page, /^Show only the items below this one/)).toHaveAccessibleDescription('This item has no children.');
    await escape(page);

    await page.getByRole('row', { name: /Alpha/ }).click();
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toHaveAccessibleDescription(/Alpha/);
    await escape(page);
    // Opened by the box: the place of the focus before it decides.
    if (info.project.name !== 'phone') {
      await page.getByRole('button', { name: 'Find an item or action' }).click();
      await expect(palette(page)).toHaveAccessibleDescription(/Alpha/);
    }
  });

  test('a picked value writes once, closes and can be undone; an item changed since is not overwritten', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    const status = async () => (await lif.graphql<{ item: { status: string } }>(`{ item(id: "${id}") { status } }`)).item.status;
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await expect(field(page)).toHaveAccessibleName('Find an item or action: Set status');
    await expect(option(page, /^todo/)).toHaveAccessibleName('todo now current');
    await pick(page, /^draft/);
    await expect(palette(page)).toBeHidden();
    await expect(toast(page, 'Set status of “Alpha” to draft.')).toBeVisible();
    await expect.poll(status).toBe('draft');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Restored “Alpha”.')).toBeVisible();
    await expect.poll(status).toBe('todo');

    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    lif.run(['update', id, '--title', 'Alpha elsewhere']);
    await expect(page.getByRole('row', { name: /Alpha elsewhere/ })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Nothing was undone. “Alpha” changed since.')).toBeVisible();
    expect(await status()).toBe('draft');
  });

  test('a value typed from two letters on writes without a step', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await field(page).fill('h');
    await expect(option(page, 'Set priority: high')).toHaveCount(0);
    await field(page).fill('hi');
    await option(page, 'Set priority: high').click();
    await expect(toast(page, 'Set priority of “Alpha” to high.')).toBeVisible();
    await expect.poll(async () => (await lif.graphql<{ item: { priority: string } }>(`{ item(id: "${id}") { priority } }`)).item.priority).toBe('high');
  });

  test('moves to a parent and back', async ({ page, lif, app }) => {
    const epic = await lif.create('Hardening', { type: 'epic' });
    const id = await lif.create('Alpha', { status: 'todo' });
    const parent = async () => (await lif.graphql<{ item: { parentId: string | null } }>(`{ item(id: "${id}") { parentId } }`)).item.parentId;
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Move to parent/).click();
    await expect(palette(page)).toContainText('Shows: epic');
    await pick(page, /^Hardening/);
    await expect(toast(page, 'Moved “Alpha” to “Hardening”.')).toBeVisible();
    await expect.poll(parent).toBe(epic);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Restored “Alpha”.')).toBeVisible();
    await expect.poll(parent).toBeNull();
  });

  test('tags: Enter adds or removes one and the step stays', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    const tags = async () => (await lif.graphql<{ item: { tags: string[] } }>(`{ item(id: "${id}") { tags } }`)).item.tags;
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Edit tags/).click();
    await field(page).fill('perf');
    await expect(option(page, 'Add “perf” as a new tag')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(palette(page)).toContainText('Added “perf”.');
    await expect.poll(tags).toEqual(['perf']);
    await expect(field(page)).toHaveValue('');
    await pick(page, /^perf/);
    await expect(palette(page)).toContainText('Removed “perf”.');
    await expect.poll(tags).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(option(page, /^Edit tags/)).toBeVisible();
  });

  test('a refused write keeps the step and says why; a conflict can be applied again', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await answerWrites(page, 'conflict-once');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await expect(palette(page).getByRole('alert')).toContainText('Nothing was changed. The item changed on disk.');
    await expect(field(page)).toHaveAccessibleName('Find an item or action: Set status');
    await palette(page).getByRole('button', { name: 'Apply again' }).click();
    await expect(toast(page, 'Set status of “Alpha” to draft.')).toBeVisible();
    await expect.poll(async () => (await lif.graphql<{ item: { status: string } }>(`{ item(id: "${id}") { status } }`)).item.status).toBe('draft');

    await page.unrouteAll();
    await answerWrites(page, 'refuse');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^todo/);
    await expect(palette(page).getByRole('alert')).toContainText('Nothing was changed. a rule says no');
    await expect(palette(page).getByRole('button', { name: 'Apply again' })).toHaveCount(0);
    await expect(option(page, /^in-progress/)).toBeEnabled();
  });

  test('a write without an answer is not called failed and not sent again', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    const seen = await answerWrites(page, 'no-answer');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await expect(palette(page).getByRole('alert')).toContainText('No answer from the server. The change may have been saved.');
    await expect(palette(page).getByRole('alert')).not.toContainText('Nothing was changed');
    await page.waitForTimeout(1000);
    expect(seen.writes).toBe(1);
  });

  test('a refusal that arrives after the palette was left stays until it is dismissed', async ({ page, lif, app, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const id = await lif.create('Alpha', { status: 'todo' });
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/graphql'),
      async (route) => {
        if (!route.request().postData()?.includes('mutation UpdateItem(')) return route.fallback();
        await answered;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, errors: [{ message: 'a rule says no', extensions: { code: 'VALIDATION_ERROR' } }] }) });
      }
    );
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    // Out of the step first, then out of the palette.
    await page.keyboard.press('Escape');
    await escape(page);
    answer();
    const notice = page.locator('#messages').getByText('“Alpha”: Nothing was changed. a rule says no');
    await expect(notice).toBeVisible();
    // A later message of the palette does not replace it: it steps aside and comes back.
    await openOnRow(page, 'Alpha');
    await option(page, /^Copy ID/).click();
    await expect(toast(page, `Copied ${id}.`)).toBeVisible();
    await page.locator('#messages').getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toBeVisible();
  });

  test('Complete, Scrap and Delete open their dialog; Cancel returns the focus to where it was', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    for (const [name, dialog] of [['Complete', /Complete/], ['Scrap', /Scrap/], ['Delete', 'Delete item']] as const) {
      const row = await openOnRow(page, 'Alpha');
      await option(page, new RegExp(`^${name}`)).click();
      await expect(palette(page)).toHaveCount(0);
      const asked = page.getByRole('dialog', { name: dialog });
      await expect(asked).toBeVisible();
      await asked.getByRole('button', { name: 'Cancel' }).click();
      await expect(asked).toHaveCount(0);
      await expect(row).toBeFocused();
    }
  });

  test('Edit opens the form; with changes in it nothing is written and the reason stands once', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Edit$/).click();
    await expect(app.edit.form()).toBeVisible();
    await app.edit.title().fill('Alpha changed');
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toContainText('Save or cancel the changes of the form first.');
    for (const name of [/^Set status/, /^Edit$/, /^Delete/]) await expect(option(page, name)).toHaveAttribute('aria-disabled', 'true');
    await expect(option(page, /^Copy ID/)).not.toHaveAttribute('aria-disabled', 'true');
    await field(page).fill('draft');
    await expect(option(page, 'Set status: draft')).toHaveAttribute('aria-disabled', 'true');
  });

  test('a finished item takes no Complete or Scrap; a stale list takes no write', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'completed' });
    await app.goto('/items');
    // Loads the palette while the server is there.
    await openOnRow(page, 'Alpha');
    await expect(option(page, /^Complete/)).toHaveAccessibleDescription('This item is already completed.');
    await escape(page);
    await lif.stopServer();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'stale');
    await openOnRow(page, 'Alpha');
    await expect(palette(page)).toContainText('The list may be out of date. Changes are paused.');
    await expect(option(page, /^Set status/)).toHaveAttribute('aria-disabled', 'true');
    await lif.startServer();
  });
});

test.describe('command palette: one item, after the fact', () => {
  const read = async (lif: { graphql: <T>(query: string) => Promise<T> }, id: string) =>
    (await lif.graphql<{ item: { title: string; status: string } }>(`{ item(id: "${id}") { title status } }`)).item;

  test('Ctrl+K while the closed palette is still in the page opens it again, on the same row', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await page.evaluate(async () => {
      // A slow frame: the dialog leaves the page with the next one only.
      const frame = window.requestAnimationFrame;
      window.requestAnimationFrame = (run) => window.setTimeout(() => frame(run), 200);
      const press = (init: KeyboardEventInit) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      press({ key: 'Escape' });
      await new Promise((resolve) => setTimeout(resolve, 20));
      const closing = document.querySelector('[role="dialog"][data-closed]');
      press({ key: 'k', ctrlKey: true });
      window.requestAnimationFrame = frame;
      if (!closing) throw new Error('the palette left the page before the key');
    });
    // Past the frame that would have taken the closed dialog away.
    await page.waitForTimeout(500);
    await expect(field(page)).toBeFocused();
    await expect(palette(page)).toHaveAccessibleDescription(/Alpha/);
  });

  // The text of the description is the form's own, which the write alone would not notice.
  for (const box of ['Title', 'Description']) {
    test(`Undo does not go past a typed ${box.toLowerCase()} the form holds unsaved`, async ({ page, lif, app }) => {
      const id = await lif.create('Alpha', { status: 'todo' });
      await app.goto('/items');
      await openOnRow(page, 'Alpha');
      await option(page, /^Set status/).click();
      await pick(page, /^draft/);
      await expect(toast(page, 'Set status of “Alpha” to draft.')).toBeVisible();
      await openOnRow(page, 'Alpha');
      await pick(page, /^Edit$/);
      const typed = app.edit.form().getByRole('textbox', { name: box });
      await typed.fill('Alpha typed');
      // The editor of the description has an Undo of its own.
      await page.locator('#messages').getByRole('button', { name: 'Undo' }).click();
      await expect(toast(page, 'Nothing was undone. Save or cancel the changes of the form first.')).toBeVisible();
      // The title is the value of an input, the description the text of an editor.
      if (box === 'Title') await expect(typed).toHaveValue('Alpha typed');
      else await expect(typed).toContainText('Alpha typed');
      expect(await read(lif, id)).toEqual({ title: 'Alpha', status: 'draft' });
    });
  }

  test('a write that lands late leaves a palette opened since alone', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/graphql'),
      async (route) => {
        if (route.request().postData()?.includes('mutation UpdateItem(')) await held;
        await route.fallback();
      }
    );
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await page.keyboard.press('Escape');
    await escape(page);
    await page.keyboard.press('Control+k');
    await field(page).fill('tra');
    release();
    await expect(toast(page, 'Set status of “Alpha” to draft.')).toBeVisible();
    await expect(field(page)).toHaveValue('tra');
  });

  test('an item that goes during a step ends the step', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await expect(option(page, /^draft/)).toBeVisible();
    lif.run(['delete', id, '--force']);
    await expect(palette(page)).toContainText('This item is gone.');
    await expect(field(page)).toHaveAccessibleName('Find an item or action');
    await field(page).fill('trash');
    await expect(option(page, /^Trash/)).toBeVisible();
    await expect(option(page, /^Theme/)).toHaveCount(0);
  });

  test('after a tag is added, its row is the active one', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    lif.run(['update', id, '--tag', 'api']);
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await option(page, /^Edit tags/).click();
    await field(page).fill('perf');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toContainText('Added “perf”.');
    await expect(field(page)).toHaveValue('');
    await expect(option(page, /^perf/)).toHaveAttribute('data-highlighted');
  });

  test('Scope narrows the list and leaves the focus in it; Copy ID copies', async ({ page, lif, app, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const epic = await lif.create('Hardening', { type: 'epic' });
    const child = await lif.create('Inside', { status: 'todo' });
    lif.run(['update', child, '--parent', epic]);
    await lif.create('Outside', { status: 'todo' });
    await app.goto('/items');
    await openOnRow(page, 'Hardening');
    await pick(page, /^Copy ID/);
    await expect(toast(page, `Copied ${epic}.`)).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(epic);

    await openOnRow(page, 'Hardening');
    await pick(page, /^Show only the items below this one/);
    await expect(page).toHaveURL(new RegExp(`scope=${epic}`));
    await expect(page.getByRole('row', { name: /Outside/ })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="grid"]'))).toBe(true);
  });
});

test.describe('command palette: keys and focus of one item', () => {
  test('Escape right after Mod+K closes the palette and leaves the drawer', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await escape(page);
    // With its code there, the palette mounts at once; the focus follows a moment later.
    for (let attempt = 0; attempt < 10; attempt++) {
      await page.keyboard.press('Control+k');
      await page.keyboard.press('Escape');
      await expect(palette(page)).toHaveCount(0);
    }
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
  });

  test('on a phone, Scope with the drawer open keeps the focus in the drawer', async ({ page, lif, app }, info) => {
    test.skip(info.project.name !== 'phone', 'only a phone covers the list');
    const epic = await lif.create('Hardening', { type: 'epic' });
    lif.run(['update', await lif.create('Inside'), '--parent', epic]);
    await app.goto(`/items?item=${epic}`);
    await expect(page.getByRole('dialog', { name: 'Hardening' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await pick(page, /^Show only the items below this one/);
    await expect(page).toHaveURL(new RegExp(`scope=${epic}`));
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-swipe-direction]'))).toBe(true);
  });
});

test.describe('command palette: what the person sees', () => {
  test('the own write is "Saving…" on its row, never a form to save first', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/graphql'),
      async (route) => {
        if (route.request().postData()?.includes('mutation UpdateItem(')) await held;
        await route.fallback();
      }
    );
    await openOnRow(page, 'Alpha');
    await option(page, /^Set status/).click();
    await pick(page, /^draft/);
    await expect(option(page, /^draft/)).toContainText('Saving…');
    await expect(palette(page)).not.toContainText('Save or cancel the changes of the form first.');
    release();
    await expect(toast(page, 'Set status of “Alpha” to draft.')).toBeVisible();
  });

  test('a value found by typing names the present one; an action off by its name keeps Enter from a lesser match', async ({ page, lif, app }) => {
    await lif.create('Alpha', { status: 'completed' });
    await app.goto('/items');
    await openOnRow(page, 'Alpha');
    await field(page).fill('bug');
    await expect(option(page, /^Set type: bug/)).toContainText('now: task');
    await field(page).fill('scrap');
    await expect(option(page, /^Scrap/)).toHaveAttribute('data-highlighted');
  });

  test('on a phone the header box opens the palette over the open item', async ({ page, lif, app }, info) => {
    test.skip(info.project.name !== 'phone', 'only there the sheet lies over the header');
    await lif.create('Alpha', { status: 'todo' });
    await app.goto('/items');
    await page.getByRole('row', { name: /Alpha/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Alpha' });
    await expect(sheet).toBeVisible();
    const box = (await page.locator('[data-over-sheet]').boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(palette(page)).toHaveAccessibleDescription(/Acts on.*Alpha/);
    await escape(page);
    await expect(sheet).toBeVisible();
  });
});

test.describe('command palette: a write that is not the palette\'s', () => {
  test('while the drawer\'s status pick is written it says Saving…, not that a form has changes', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname.endsWith('/graphql'),
      async (route) => {
        if (route.request().postData()?.includes('mutation UpdateItem(')) await held;
        await route.fallback();
      }
    );
    const sheet = page.getByRole('dialog', { name: 'Alpha' });
    await sheet.getByRole('button', { name: /^Status/ }).click();
    await page.getByRole('menuitemradio', { name: /^draft/ }).or(page.getByRole('menuitem', { name: /^draft/ })).click();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toContainText('Saving…');
    await expect(palette(page)).not.toContainText('Save or cancel the changes of the form first.');
    release();
    await expect(palette(page)).not.toContainText('Saving…');
    await expect(option(page, /^Set status/)).not.toHaveAttribute('aria-disabled', 'true');
  });
});
