import type { Locator, Page } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { answerWrites, holdFeed, metaOf, refusal, type App } from './pages';
import { test, expect } from './app';

// The edit form at full width (beans-b63d): the width of the drawer, the layout, the state line, Mod+S, the focus on a message, and no
// typed text lost on any way out. Ways out that item-edit.spec.ts holds already (Cancel and Escape, Back, another item) stay there.

type Lif = { create: (title: string, opts?: object) => Promise<string> };

/** Opens the item's drawer, then its form. */
async function edit(lif: Lif, app: App, title: string, opts: object = {}) {
  const id = await lif.create(title, opts);
  await app.goto(`/items?item=${id}`);
  await app.edit.pencil().click();
  await expect(app.edit.title()).toBeFocused();
  return id;
}

const list = (page: Page) => page.locator('main table');
const stateLine = (app: App) => app.edit.form().getByRole('status');
const question = (page: Page) => page.getByRole('dialog', { name: 'Discard changes?' });
const toggle = (page: Page, name: 'Expand' | 'Collapse') => page.getByRole('button', { name, exact: true });
const left = async (locator: Locator) => (await locator.boundingBox())!.x;

test.describe('the width of the drawer', () => {
  test.skip(({ viewport }) => viewport!.width < SIZES.tablet.width, 'the sheet of a phone has its width');

  test('the form opens at the whole width, two columns, and Save gives the width back', async ({ page, lif, app }) => {
    await edit(lif, app, 'Wide form');
    await expect(toggle(page, 'Collapse')).toBeVisible();
    await expect(list(page)).toBeHidden();
    const type = app.edit.menuButton('Type');
    expect(await left(type)).toBeGreaterThan((await left(app.edit.title())) + 300);
    await app.edit.title().fill('Wide form, saved');
    await app.edit.save().click();
    await expect(app.edit.form()).toBeHidden();
    await expect(toggle(page, 'Expand')).toBeVisible();
    await expect(list(page)).toBeVisible();
  });

  test('Edit in the row menu opens the form at the whole width, and Cancel gives the width back', async ({ page, lif, app }) => {
    await lif.create('From the menu');
    await app.goto('/items');
    await app.items.rowMenu('From the menu').click();
    await app.items.menuEntry('Edit').click();
    await expect(app.edit.title()).toBeFocused();
    await expect(toggle(page, 'Collapse')).toBeVisible();
    await app.edit.cancel().click();
    await expect(toggle(page, 'Expand')).toBeVisible();
  });

  test('a width the person chose while the form was open stays after it closes', async ({ page, lif, app }) => {
    await edit(lif, app, 'Chosen width');
    await toggle(page, 'Collapse').click();
    // One column: the type stands under the title, not beside it.
    expect(await left(app.edit.menuButton('Type'))).toBeLessThan((await left(app.edit.title())) + 20);
    await toggle(page, 'Expand').click();
    await app.edit.cancel().click();
    await expect(toggle(page, 'Collapse')).toBeVisible();
  });
});

test.describe('typed text stays', () => {
  test('through collapse, expand and a window that crosses the tablet breakpoint both ways, without a question', async ({ page, lif, app }, info) => {
    await edit(lif, app, 'Crossing');
    await app.edit.title().fill('Typed before the window turned');
    const narrow = info.project.name === 'phone' ? SIZES.tablet : SIZES.phone;
    const before = page.viewportSize()!;
    for (const size of [narrow, before]) {
      await page.setViewportSize(size);
      await expect(app.edit.title()).toHaveValue('Typed before the window turned');
      const width = page.getByRole('button', { name: /^(Expand|Collapse)$/ });
      await width.click();
      await width.click();
      await expect(app.edit.title()).toHaveValue('Typed before the window turned');
      await expect(question(page)).toBeHidden();
    }
    await expect(stateLine(app)).toHaveText('Not saved');
  });

  test('on Close: Keep editing keeps the address, the drawer and the text', async ({ page, lif, app }) => {
    await edit(lif, app, 'Close me');
    await app.edit.title().fill('Typed, then Close');
    const address = page.url();
    await app.items.closeButton().click();
    await expect(question(page).getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Typed, then Close');
    expect(page.url()).toBe(address);
    await app.items.closeButton().click();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(app.items.drawer()).toHaveCount(0);
  });

  test('on a press outside the sheet of a phone: it asks, and Keep editing keeps the text', async ({ page, lif, app }, info) => {
    test.skip(info.project.name !== 'phone', 'a docked drawer does not close on an outside press');
    await edit(lif, app, 'Outside press');
    await app.edit.title().fill('Typed, then a press outside');
    await page.mouse.click(20, 20); // the strip of page above the sheet
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Typed, then a press outside');
  });

  test('on Back: Keep editing keeps the address and the text', async ({ page, lif, app }) => {
    const id = await lif.create('Back me');
    await app.goto('/items');
    await app.items.select('Back me');
    await app.edit.pencil().click();
    await app.edit.title().fill('Typed, then Back');
    await page.goBack();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Typed, then Back');
    expect(new URL(page.url()).search).toContain(id);
  });

  test('on a step of the stack: going back to an earlier item asks, and Keep editing keeps the text', async ({ page, lif, app }) => {
    const parent = await lif.create('Stack parent', { type: 'milestone' });
    const child = await lif.create('Stack child', { parent });
    await app.goto(`/items?item=${child}`);
    await app.items.details().getByRole('link', { name: 'Stack parent' }).click();
    await expect(app.items.drawerOf('Stack parent')).toBeVisible();
    await app.edit.pencil().last().click();
    await app.edit.title().fill('Typed, then a step back');
    // Expanded, the earlier item is a step of the path; on a phone it is a line above the sheet.
    const back = page.getByRole('navigation', { name: 'Path' }).getByRole('button', { name: 'Stack child' }).or(app.items.spine('Stack child'));
    await back.click();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Typed, then a step back');
    await back.click();
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(app.items.drawerOf('Stack child')).toBeVisible();
    await expect(app.edit.form()).toHaveCount(0);
  });

  test('on a reload: the browser asks before it leaves', async ({ page, lif, app }) => {
    await edit(lif, app, 'Reload me');
    await app.edit.title().fill('Typed, then reload');
    const asked = page.waitForEvent('dialog');
    void page.evaluate(() => location.reload());
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
    await expect(app.edit.title()).toHaveValue('Typed, then reload');
  });

  test('on a change from outside: the banner shows, the text and the focus stay', async ({ lif, app }) => {
    const id = await edit(lif, app, 'Changed outside');
    await app.edit.title().fill('My words');
    lif.run(['update', id, '--title', 'Their words']);
    await expect(app.edit.banner()).toBeVisible();
    await expect(app.edit.title()).toHaveValue('My words');
    await expect(app.edit.title()).toBeFocused();
    await expect(stateLine(app)).toContainText('Changed on disk, not saved.');
    await expect(app.edit.save()).toBeDisabled();
    await stateLine(app).getByRole('button', { name: 'Show message' }).click();
    await expect(app.edit.banner().locator('xpath=..')).toBeFocused();
  });

  test('on a refused save: the text stays, and the message is brought into view and focused', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', refusal('title is not allowed here'));
    await edit(lif, app, 'Refused');
    await app.edit.title().fill('Refused words');
    await app.edit.save().click();
    const message = app.edit.form().getByRole('alert');
    await expect(message).toContainText('title is not allowed here');
    await expect(message.locator('xpath=..')).toBeFocused();
    await expect(message).toBeInViewport();
    await expect(app.edit.title()).toHaveValue('Refused words');
    await expect(stateLine(app)).toContainText('Not saved.');
    await expect(app.edit.save()).toBeEnabled();
  });
});

test.describe('the foot and Mod+S', () => {
  test('Mod+S saves and keeps the form; the state line follows', async ({ page, lif, app }) => {
    const id = await edit(lif, app, 'Shortcut');
    await expect(stateLine(app)).toHaveText('No changes');
    await app.edit.title().fill('Saved by the keys');
    await expect(stateLine(app)).toHaveText('Not saved');
    await page.keyboard.press('ControlOrMeta+s');
    await expect(stateLine(app)).toHaveText('Saved');
    await expect.poll(metaOf(lif, id)).toContain('Saved by the keys');
    await expect(app.edit.title()).toHaveValue('Saved by the keys');
    await app.edit.title().fill('Saved by the keys, once more');
    await expect(stateLine(app)).toHaveText('Not saved');
    // A second save writes on the version the first one made: no conflict with itself.
    await page.keyboard.press('ControlOrMeta+s');
    await expect(stateLine(app)).toHaveText('Saved');
    await expect.poll(metaOf(lif, id)).toContain('once more');
    await expect(app.edit.banner()).toBeHidden();
    // Saved: leaving asks nothing.
    await app.edit.cancel().click();
    await expect(app.edit.form()).toBeHidden();
    await expect(question(page)).toBeHidden();
  });

  test('a change of the list behind a form with changes asks nothing', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'the sheet of a phone covers the list');
    await edit(lif, app, 'Search behind');
    await app.edit.title().fill('Kept while searching');
    await toggle(page, 'Collapse').click();
    const box = page.getByRole('searchbox', { name: 'Search items' });
    if (!(await box.isVisible())) await page.getByRole('button', { name: 'Search items' }).click();
    await box.fill('Search');
    await expect.poll(() => new URL(page.url()).search).toContain('q=');
    await expect(question(page)).toBeHidden();
    await expect(app.edit.title()).toHaveValue('Kept while searching');
  });

  test('Save is off while a status write runs', async ({ page, lif, app }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await answerWrites(page, 'UpdateItem', async (route) => {
      await held;
      await route.continue();
    });
    await edit(lif, app, 'Status runs', { status: 'todo' });
    await app.edit.pick('Status', 'in-progress');
    await expect(stateLine(app)).toHaveText('Saving');
    await expect(app.edit.save()).toBeDisabled();
    release();
    await expect(app.edit.save()).toBeEnabled();
  });

  test('typing while a save runs keeps the form open with the newer text', async ({ page, lif, app }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await answerWrites(page, 'UpdateItem', async (route) => {
      await held;
      await route.continue();
    });
    const feed = await holdFeed(page);
    await edit(lif, app, 'Typing on');
    feed.hold();
    await app.edit.title().fill('First');
    await app.edit.save().click();
    await expect(stateLine(app)).toHaveText('Saving');
    await app.edit.title().fill('First and more');
    release();
    await expect(stateLine(app)).toHaveText('Not saved');
    await expect(app.edit.title()).toHaveValue('First and more');
    feed.release();
    await expect(app.edit.title()).toHaveValue('First and more');
  });
});
