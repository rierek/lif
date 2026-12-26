import type { Locator, Page, Route } from '@playwright/test';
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

  test('a long column of fields opens at its top and stretches no gap of the text beside it', async ({ page, lif, app }) => {
    const id = await lif.create('Long side', { status: 'todo' });
    for (let n = 1; n <= 8; n++) lif.run(['update', id, '--blocked-by', await lif.create(`Blocker number ${n} with a title over two lines`)]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await app.goto(`/items?item=${id}`);
    await app.edit.pencil().click();
    const form = app.edit.form();
    const type = form.getByRole('button', { name: /^Type: / });
    await expect(form.getByTestId('link-entry')).toHaveCount(8);
    await expect(type).toBeInViewport({ ratio: 1 });
    const label = (await form.getByText('Title', { exact: true }).boundingBox())!;
    const box = (await app.edit.title().boundingBox())!;
    expect(box.y - label.y - label.height).toBeLessThanOrEqual(12);
  });

  test('a window of 1024 px shows two columns, and only the text and the fields beside it scroll', async ({ page, lif, app }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await edit(lif, app, 'Narrow desk');
    expect(await left(app.edit.menuButton('Type'))).toBeGreaterThan((await left(app.edit.title())) + 300);
    await expect(app.edit.form().locator('.cm-content')).toBeInViewport();
    const spare = await app.edit.form().evaluate((form) => {
      const panel = form.closest('[role=dialog]')!;
      const fields = form.firstElementChild!;
      return [panel.scrollHeight - panel.clientHeight, fields.scrollHeight - fields.clientHeight];
    });
    expect(spare).toEqual([0, 0]);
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
      // Only the docked sheet of a desk changes its width; the edge sheet of a narrower window has no Expand.
      if (size.width >= SIZES.desktop.width) {
        await width.click();
        await width.click();
      } else await expect(width).toHaveCount(0);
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
    await page.mouse.click(20, 20);
    await question(page).getByRole('button', { name: 'Discard' }).click();
    await expect(app.items.drawer()).toHaveCount(0);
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

test.describe('ways out of a changed form', () => {
  for (const how of ['address', 'clicks'] as const) {
    test(`the pencil of an older sheet (stack from the ${how}): it asks; Keep editing keeps the form, Discard opens the older one`, async ({ page, lif, app }, info) => {
      test.skip(info.project.name !== 'desk', 'two full sheets need a wide screen');
      await page.setViewportSize({ width: 1700, height: 900 });
      const parent = await lif.create('Older sheet', { type: 'epic' });
      const child = await lif.create('Newer sheet', { parent });
      if (how === 'address') await app.goto(`/items?item=${parent}&item=${child}`);
      else {
        await app.goto(`/items?item=${parent}`);
        await app.items.relation('Older sheet', 'Newer sheet').click();
      }
      await app.items.drawerOf('Newer sheet').getByRole('button', { name: 'Edit item' }).click();
      await app.edit.title().fill('Typed on the newer one');
      await toggle(page, 'Collapse').click();
      const older = app.items.drawerOf('Older sheet').getByRole('button', { name: 'Edit item' });
      await older.click();
      await question(page).getByRole('button', { name: 'Keep editing' }).click();
      await expect(app.edit.title()).toHaveValue('Typed on the newer one');
      await older.click();
      await question(page).getByRole('button', { name: 'Discard' }).click();
      await expect(app.edit.title()).toHaveValue('Older sheet');
    });
  }

  test('a deleted item with a typed change still asks before it goes', async ({ page, lif, app }) => {
    const id = await edit(lif, app, 'Deleted meanwhile');
    await app.edit.title().fill('Words nobody saved');
    lif.run(['delete', '-f', id]);
    await expect(page.getByTestId('gone-banner')).toBeVisible();
    await expect(app.edit.title()).toHaveValue('Words nobody saved');
    await app.items.closeButton().click();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Words nobody saved');
  });

  test('Edit of another row, then Keep editing: a later click on that row opens the read view', async ({ page, lif, app }, info) => {
    test.skip(info.project.name !== 'desk', 'the sheet of a phone covers the list');
    await edit(lif, app, 'Form on this one');
    await lif.create('Edit asked of this one');
    await app.edit.title().fill('Changed first');
    await toggle(page, 'Collapse').click();
    await app.items.rowMenu('Edit asked of this one').click();
    await app.items.menuEntry('Edit').click();
    await question(page).getByRole('button', { name: 'Keep editing' }).click();
    await app.edit.save().click();
    await expect(app.edit.form()).toBeHidden();
    await app.items.select('Edit asked of this one');
    await expect(app.items.drawerOf('Edit asked of this one')).toBeVisible();
    await expect(app.edit.form()).toBeHidden();
  });

  /** Holds the write of a save until `answer` is called; `then` says how the server answers. */
  async function heldSave(page: Page, then?: (route: Route) => Promise<void>) {
    let answer!: () => void;
    const held = new Promise<void>((resolve) => (answer = resolve));
    await answerWrites(page, 'UpdateItem', async (route) => {
      await held;
      await (then ? then(route) : route.continue());
    });
    return answer;
  }

  test('Cancel while a save runs waits for the answer and closes, with no question', async ({ page, lif, app }) => {
    const answer = await heldSave(page);
    await edit(lif, app, 'On its way');
    await app.edit.title().fill('Sent words');
    await app.edit.save().click();
    await expect(stateLine(app)).toHaveText('Saving');
    await app.edit.cancel().click();
    await expect(app.edit.title()).toHaveValue('Sent words');
    answer();
    await expect(app.edit.form()).toBeHidden();
    await expect(question(page)).toHaveCount(0);
    await expect(app.items.drawerOf('Sent words')).toBeVisible();
  });

  test('Close while a save runs that is refused: the form stays with the message, with no question', async ({ page, lif, app }) => {
    const answer = await heldSave(page, refusal('not allowed now'));
    await edit(lif, app, 'Refused on its way');
    await app.edit.title().fill('Refused words');
    await app.edit.save().click();
    await expect(stateLine(app)).toHaveText('Saving');
    await app.items.closeButton().click();
    answer();
    await expect(app.edit.form().getByRole('alert')).toContainText('not allowed now');
    await expect(question(page)).toHaveCount(0);
    await expect(app.edit.title()).toHaveValue('Refused words');
  });

  const leaving = (page: Page) => page.getByRole('dialog', { name: 'Leave without the answer?' });

  test('a server that does not answer: leaving asks after 10 s; Stay keeps the form, Leave drops it, a late refusal is said', async ({ page, lif, app }) => {
    await page.clock.install();
    const answer = await heldSave(page, refusal('not allowed now'));
    await edit(lif, app, 'Silent server');
    await app.edit.title().fill('Into the silence');
    await app.edit.save().click();
    await app.edit.cancel().click();
    await expect(stateLine(app)).toHaveText('Saving. The form closes after the answer.');
    await page.clock.fastForward(10_000);
    await expect(leaving(page)).toContainText('The change may still be saved.');
    await leaving(page).getByRole('button', { name: 'Stay' }).click();
    await expect(stateLine(app)).toHaveText('No answer from the server yet.');
    await expect(app.edit.save()).toBeDisabled();
    await expect(app.edit.title()).toHaveValue('Into the silence');
    await app.items.closeButton().click();
    await leaving(page).getByRole('button', { name: 'Leave' }).click();
    await expect(app.items.drawer()).toHaveCount(0);
    answer();
    await expect(page.getByText('“Silent server”: not allowed now')).toBeVisible();
  });

  test('the late refusal of a form that was left is said on another page too', async ({ page, lif, app }) => {
    await page.clock.install();
    const answer = await heldSave(page, refusal('not allowed now'));
    await edit(lif, app, 'Left for the trash');
    await app.edit.title().fill('Refused words');
    await app.edit.save().click();
    await app.edit.cancel().click();
    await page.clock.fastForward(10_000);
    await leaving(page).getByRole('button', { name: 'Leave' }).click();
    await expect(app.edit.form()).toBeHidden();
    if ((page.viewportSize()?.width ?? 0) < SIZES.tablet.width) await app.items.closeButton().click();
    await page.getByRole('link', { name: 'Trash' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Trash' })).toBeVisible();
    answer();
    await expect(page.locator('#messages')).toContainText('“Left for the trash”: not allowed now');
  });

  test('two left saves that are refused together are both said, and a refusal comes back after the message of a delete', async ({ page, lif, app }) => {
    await page.clock.install();
    const answer = await heldSave(page, refusal('not allowed now'));
    for (const title of ['First left', 'Second left', 'Thrown away']) await lif.create(title);
    await app.goto('/items');
    for (const title of ['First left', 'Second left']) {
      await app.items.select(title);
      await app.edit.pencil().click();
      await app.edit.title().fill(`${title}, typed`);
      await app.edit.save().click();
      await app.edit.cancel().click();
      await page.clock.runFor(10_000);
      await leaving(page).getByRole('button', { name: 'Leave' }).click();
      await expect(app.edit.form()).toBeHidden();
      await app.items.closeButton().click();
      await expect(app.items.drawer()).toHaveCount(0);
    }
    answer();
    const messages = page.locator('#messages');
    const dismiss = () => messages.getByRole('button', { name: 'Dismiss' }).click();
    await expect(messages).toContainText('left”: not allowed now');
    const shown = (await messages.innerText()).includes('First left') ? ['First left', 'Second left'] : ['Second left', 'First left'];
    // The delete of another item says its own message at once; the refusal steps aside and comes back.
    await app.items.rowMenu('Thrown away').click();
    await app.items.menuEntry('Delete').click();
    await page.getByRole('button', { name: 'Move to trash' }).click();
    await expect(messages).toContainText('Moved “Thrown away” to the trash.');
    await expect(messages).not.toContainText('not allowed now');
    await dismiss();
    await expect(messages).toContainText(`“${shown[0]}”: not allowed now`);
    await dismiss();
    await expect(messages).toContainText(`“${shown[1]}”: not allowed now`);
  });

  test('while a save the person left still runs, the item takes no other write; a late refusal does not come back in its form', async ({ page, lif, app }) => {
    await page.clock.install();
    const answer = await heldSave(page, refusal('not allowed now'));
    await lif.create('The other one');
    await edit(lif, app, 'Left behind');
    await app.edit.title().fill('A refused title');
    await app.edit.save().click();
    await app.edit.cancel().click();
    await page.clock.fastForward(10_000);
    await leaving(page).getByRole('button', { name: 'Leave' }).click();
    await expect(app.edit.form()).toBeHidden();
    await expect(app.edit.menuButton('Status')).toBeDisabled();
    await expect(app.edit.menuButton('Status')).toHaveAttribute('title', 'Still waiting for the server.');
    await expect(app.edit.pencil()).toBeDisabled();
    // Another item's form is open when the refusal comes. The sheet of a phone covers the list: it closes first.
    const go = async (title: string) => {
      if ((page.viewportSize()?.width ?? 0) < SIZES.tablet.width) await app.items.closeButton().click();
      await app.items.select(title);
    };
    await go('The other one');
    await app.edit.pencil().click();
    answer();
    await expect(page.getByText('“Left behind”: not allowed now')).toBeVisible();
    await app.edit.cancel().click();
    await go('Left behind');
    await app.edit.pencil().click();
    await expect(app.edit.title()).toHaveValue('Left behind');
  });

  test('a status pick without an answer: Save waits for it, and its failure leaves the typed form as it was', async ({ page, lif, app }) => {
    const id = await lif.create('Pick then save', { status: 'todo', body: 'Old text' });
    let drop!: () => void;
    const dropped = new Promise<void>((resolve) => (drop = resolve));
    let writes = 0;
    await answerWrites(page, 'UpdateItem', async (route) => {
      if (writes++ > 0) return route.fallback();
      await dropped;
      await route.abort();
    });
    await app.goto(`/items?item=${id}`);
    await app.edit.pick('Status', 'in-progress');
    await app.edit.pencil().click();
    await app.edit.title().fill('Typed title');
    const text = app.edit.form().locator('.cm-content');
    await text.click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.type(' typed');
    await expect(app.edit.save()).toBeDisabled();
    drop();
    await expect(app.edit.save()).toBeEnabled();
    await expect(app.edit.title()).toHaveValue('Typed title');
    await expect(text).toContainText('Old text typed');
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect.poll(async () => (await lif.graphql<{ item: { title: string; body: string; status: string } }>(`{ item(id: "${id}") { title body status } }`))?.item).toEqual({ title: 'Typed title', body: 'Old text typed', status: 'todo' });
  });

  test('Leave while the new parent is still being created: the item takes no change until the whole save has ended', async ({ page, lif, app }) => {
    let create!: () => void;
    const created = new Promise<void>((resolve) => (create = resolve));
    await answerWrites(page, 'CreateItem', async (route) => {
      await created;
      await route.fallback();
    });
    await lif.create('An older epic', { type: 'epic' });
    const id = await edit(lif, app, 'Parent on its way');
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('A brand new epic');
    await app.edit.option(/Create/).first().click();
    await app.edit.save().click();
    await app.items.closeButton().click();
    // The question comes after the 10 s a way out waits for the answer.
    await leaving(page).getByRole('button', { name: 'Leave' }).click({ timeout: 15_000 });
    // Without its sheet, the row menu keeps Complete and Scrap off.
    await app.items.rowMenu('Parent on its way').click();
    for (const entry of ['Complete', 'Scrap']) await expect(app.items.menuEntry(entry)).toHaveAttribute('aria-disabled', 'true');
    await app.items.closeMenu();
    await app.items.select('Parent on its way');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.edit.pencil()).toBeDisabled();
    create();
    await expect.poll(metaOf(lif, id)).toContain('parent:');
    await expect(app.edit.pencil()).toBeEnabled();
  });

  test('Back with no answer for 10 s: Leave goes back, and the late success is only the live update', async ({ page, lif, app }) => {
    await page.clock.install();
    const answer = await heldSave(page);
    await lif.create('Gone before the answer');
    await app.goto('/items');
    await app.items.select('Gone before the answer');
    await app.edit.pencil().click();
    await app.edit.title().fill('Landed after all');
    await app.edit.save().click();
    await page.goBack();
    await page.clock.fastForward(10_000);
    await leaving(page).getByRole('button', { name: 'Leave' }).click();
    await expect(app.items.drawer()).toHaveCount(0);
    answer();
    await expect(app.items.row('Landed after all')).toBeVisible();
    await expect(page.getByText(/Gone before the answer”:/)).toHaveCount(0);
  });

  test('a one-click status change whose connection breaks says that it may have been saved', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', (route) => route.abort('failed'));
    const id = await lif.create('Broken status');
    await app.goto(`/items?item=${id}`);
    await app.edit.pick('Status', 'in-progress');
    const notice = app.items.drawer().getByTestId('write-notice');
    await expect(notice).toContainText('No answer from the server.');
    await expect(notice).toContainText('The change may have been saved.');
    await expect(notice).not.toContainText('not saved');
  });

  /** Asks for a new parent in the open form. */
  async function newParent(app: App, title: string) {
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill(title);
    await app.page.getByRole('option', { name: new RegExp(`Create “${title}” as`) }).click();
  }

  test('a new parent whose create gets no answer is not sent again on the next Save', async ({ page, lif, app }) => {
    let creates = 0;
    await answerWrites(page, 'CreateItem', (route) => {
      creates += 1;
      return route.abort('failed');
    });
    await lif.create('Some epic', { type: 'epic' });
    await edit(lif, app, 'Orphan');
    await app.edit.title().fill('Orphan, renamed');
    await newParent(app, 'Fresh parent');
    await app.edit.save().click();
    await expect(app.edit.form().getByRole('alert')).toContainText('“Fresh parent” may exist already: pick it from the list, or create it again.');
    await expect(app.edit.parentField()).toContainText('No parent');
    await app.edit.save().click();
    await expect(app.edit.form()).toBeHidden();
    expect(creates).toBe(1);
  });

  test('a created parent and a change without an answer: nothing says that the change was not saved', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', (route) => route.abort('failed'));
    await lif.create('Some epic', { type: 'epic' });
    await edit(lif, app, 'Child to be');
    await newParent(app, 'Made parent');
    await app.edit.save().click();
    const message = app.edit.form().getByRole('alert');
    await expect(message).toContainText(/“Made parent” \(.+\) was created\. No answer from the server\. The change may have been saved\./);
    await expect(message).not.toContainText('not saved');
  });

  test('Back while a save runs waits for the answer and then goes back', async ({ page, lif, app }) => {
    const answer = await heldSave(page);
    await lif.create('Back while saving');
    await app.goto('/items');
    await app.items.select('Back while saving');
    await app.edit.pencil().click();
    await app.edit.title().fill('Saved on the way back');
    await app.edit.save().click();
    await expect(stateLine(app)).toHaveText('Saving');
    await page.goBack();
    answer();
    await expect(app.items.drawer()).toHaveCount(0);
    await expect(app.items.row('Saved on the way back')).toBeVisible();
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
    const box = page.getByRole('searchbox', { name: 'Search this list' });
    if (!(await box.isVisible())) await page.getByRole('button', { name: 'Search this list' }).click();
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
