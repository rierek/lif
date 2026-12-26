import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerWrites, holdFeed, metaOf, refusal } from './pages';
import { SIZES } from '../src/lib/breakpoints';
import { test, expect } from './app';

// Editing in the drawer (owner pick D, beans-o0w9): the one-click status menu of the head, the edit form and its Save, the conflict
// banner, a refused write, the read-only state, Discard changes? and the navigation guard.

/** Opens the item's drawer and waits for its title. */
async function open(lif: { create: (title: string, opts?: object) => Promise<string> }, app: import('./pages').App, title: string, opts: object = {}) {
  const id = await lif.create(title, opts);
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle(title)).toBeVisible();
  await expect(app.edit.menuButton('Status')).not.toHaveAttribute('aria-disabled', 'true');
  return id;
}

test.describe('status menu', () => {
  test('offers the open statuses in configuration order, the current checked; a pick shows at once and is in the file', async ({ lif, app }) => {
    const id = await open(lif, app, 'Edit status', { status: 'todo' });
    await app.edit.menuButton('Status').click();
    await expect(app.edit.choices()).toHaveText(['in-progress', 'todo', 'draft']);
    await expect(app.edit.choice('todo')).toHaveAttribute('aria-checked', 'true');
    await app.edit.choice('in-progress').click();
    await expect(app.edit.menuButton('Status')).toHaveAccessibleName('Status: in-progress');
    await expect.poll(metaOf(lif, id)).toContain('status: in-progress');
    await expect(app.edit.banner()).toBeHidden();
  });

  test('works by keyboard: Enter opens, Escape closes the menu and keeps the drawer, the arrows and Enter pick', async ({ page, lif, app }) => {
    const id = await open(lif, app, 'Edit keys', { status: 'todo' });
    await app.edit.menuButton('Status').focus();
    await page.keyboard.press('Enter');
    await expect(app.edit.choices().first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.edit.choices()).toHaveCount(0);
    await expect(app.items.drawer()).toBeVisible();
    await expect(app.edit.menuButton('Status')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(app.edit.choices().first()).toBeVisible();
    for (let step = 0; step < 3 && !(await app.edit.choice('draft').evaluate((el) => el === document.activeElement)); step++) await page.keyboard.press('ArrowDown');
    await expect(app.edit.choice('draft')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(metaOf(lif, id)).toContain('status: draft');
    await expect(app.items.drawer()).toBeVisible();
  });

  test('a foreign write in between shows the banner; Show differences lists both values; Keep mine writes the pending one', async ({ page, lif, app }) => {
    const feed = await holdFeed(page);
    const id = await open(lif, app, 'Edit conflict', { status: 'todo' });
    feed.hold();
    lif.update(id, { status: 'draft' }); // the file moves on; the page does not hear of it
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.banner()).toContainText('This item changed on disk since you opened it.');
    await expect(app.edit.banner()).toContainText('Your change is not saved yet.');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.edit.menuButton('Status')).toHaveAccessibleDescription(/changed on disk/);
    feed.release();
    await feed.caughtUp(lif, id);
    await app.edit.bannerButton('Show differences').click();
    await expect(app.edit.differences()).toHaveCount(1);
    await expect(app.edit.differences().getByTestId('difference-disk')).toHaveText('draft');
    await expect(app.edit.differences().getByTestId('difference-pending')).toHaveText('in-progress');
    await app.edit.bannerButton('Keep mine').click();
    await expect(app.edit.banner()).toBeHidden();
    await expect.poll(metaOf(lif, id)).toContain('status: in-progress');
    await expect(app.items.drawerTitle('Edit conflict')).toBeFocused();
  });

  test('Reload drops the pending change and shows the stored value', async ({ page, lif, app }) => {
    const feed = await holdFeed(page);
    const id = await open(lif, app, 'Edit reload', { status: 'todo' });
    feed.hold();
    lif.update(id, { status: 'draft' });
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.banner()).toBeVisible();
    feed.release();
    await app.edit.bannerButton('Reload').click();
    await expect(app.edit.banner()).toBeHidden();
    await expect(app.edit.menuButton('Status')).toHaveAccessibleName('Status: draft');
    expect(metaOf(lif, id)()).toContain('status: draft');
  });

  test('another refusal shows the server message and the stored value again', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', refusal('status "in-progress" is not allowed here'));
    const id = await open(lif, app, 'Edit refused', { status: 'todo' });
    await app.edit.pick('Status', 'in-progress');
    await expect(app.edit.notice()).toContainText('status "in-progress" is not allowed here');
    await expect(app.edit.menuButton('Status')).toHaveAccessibleName('Status: todo');
    expect(metaOf(lif, id)()).toContain('status: todo');
    await app.edit.notice().getByRole('button', { name: 'Dismiss' }).click();
    await expect(app.edit.notice()).toBeHidden();
  });

  test('a write answered with 403 turns the view read-only: the status menu and the pencil are off with the reason', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) }));
    await open(lif, app, 'Edit forbidden', { status: 'todo' });
    await app.edit.pick('Status', 'in-progress');
    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await expect(app.edit.menuButton('Status')).toHaveAttribute('aria-disabled', 'true');
    await expect(app.edit.menuButton('Status')).toHaveAccessibleDescription(/refuses changes/);
    await expect(app.edit.menuButton('Status')).toHaveAccessibleName('Status: todo');
    await expect(app.edit.pencil()).toBeDisabled();
  });
});

test.describe('edit form', () => {
  test('the pencil opens the form; Save writes title, type and priority as one write with ifMatch, and the form closes', async ({ page, lif, app }) => {
    const id = await open(lif, app, 'Form one', { priority: 'high' });
    await app.edit.pencil().click();
    await expect(app.edit.title()).toBeFocused();
    expect(await app.edit.title().evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 8]);
    await page.keyboard.type('  Form renamed  ');
    await app.edit.menuButton('Type').click();
    await expect(app.edit.choices()).toHaveText(['milestone', 'epic', 'feature', 'bug', 'task']);
    await app.edit.choice('bug').click();
    await app.edit.menuButton('Priority').click();
    await expect(app.edit.choices()).toHaveText(['critical', 'high', 'normal', 'low', 'deferred', 'No priority']);
    await app.edit.choice('No priority').click();
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: No priority');
    const writes: string[] = [];
    page.on('request', (request) => {
      if ((request.postData() ?? '').includes('mutation UpdateItem')) writes.push(request.postData()!);
    });
    await app.edit.save().click();
    await expect(app.edit.form()).toBeHidden();
    await expect(app.items.drawerTitle('Form renamed')).toBeVisible();
    await expect.poll(metaOf(lif, id)).toContain('title: Form renamed');
    expect(metaOf(lif, id)()).toContain('type: bug');
    expect(readFileSync(join(lif.lifPath, readdirSync(lif.lifPath).find((f) => f.startsWith(id))!), 'utf-8')).not.toMatch(/^priority:/m);
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0]!).variables.input).toMatchObject({ title: 'Form renamed', type: 'bug', priority: '', ifMatch: expect.any(String) });
  });

  test('Edit in the row menu opens the drawer with the form; Save is off while the title is blank', async ({ lif, app }) => {
    await lif.create('From the row');
    await app.goto('/items');
    await app.items.rowMenu('From the row').click();
    await expect(app.items.menuEntry('Edit').first()).toBeVisible();
    await app.page.getByRole('menuitem').first().click();
    await expect(app.edit.form()).toBeVisible();
    await expect(app.edit.title()).toHaveValue('From the row');
    await app.edit.title().fill('   ');
    await expect(app.edit.save()).toBeDisabled();
  });

  test('Cancel and Escape with changes ask Discard changes?; Keep editing keeps them, Discard drops them', async ({ page, lif, app }) => {
    const id = await open(lif, app, 'Form cancel');
    await app.edit.pencil().click();
    await app.edit.title().fill('Never saved');
    await app.edit.cancel().click();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.discardDialog()).toHaveCount(0);
    await expect(app.edit.title()).toHaveValue('Never saved');
    await app.edit.title().focus();
    await page.keyboard.press('Escape');
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.form()).toBeHidden();
    await expect(app.items.drawerTitle('Form cancel')).toBeVisible();
    expect(metaOf(lif, id)()).toContain('title: Form cancel');
    // Without a change Cancel closes at once.
    await app.edit.pencil().click();
    await app.edit.cancel().click();
    await expect(app.edit.form()).toBeHidden();
    await expect(app.edit.discardDialog()).toHaveCount(0);
  });

  test('Back with changes asks Discard changes?; Discard goes back', async ({ page, lif, app }) => {
    await lif.create('Back here');
    await app.goto('/items');
    await app.items.select('Back here');
    await app.edit.pencil().click();
    await app.edit.title().fill('Pending text');
    await page.goBack();
    await expect(app.edit.discardDialog()).toBeVisible();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(page).toHaveURL(/item=/);
    await expect(app.edit.title()).toHaveValue('Pending text');
    await page.goBack();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(page).not.toHaveURL(/item=/);
  });

  test('opening another item with changes asks Discard changes?; Discard opens it', async ({ page, lif, app }, info) => {
    // On a phone the drawer is a modal sheet over the list: no other item opens while it is up.
    test.skip(info.project.name === 'phone', 'the list is behind the modal sheet');
    const other = await lif.create('Other item');
    await open(lif, app, 'Edited item');
    await app.edit.pencil().click();
    await app.edit.title().fill('Pending text');
    // The form stands at the whole width: the list comes back with Collapse.
    await app.items.drawer().getByRole('button', { name: 'Collapse' }).click();
    await app.items.domRow('Other item').click({ force: true });
    await expect(app.edit.discardDialog()).toBeVisible();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Pending text');
    await app.items.domRow('Other item').click({ force: true });
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(page).toHaveURL(new RegExp(`item=${other}`));
    await expect(app.items.drawerTitle('Other item')).toBeVisible();
  });

  test('a live event while typing keeps the typed text and shows the banner in the form; Keep mine writes it', async ({ page, lif, app }) => {
    const feed = await holdFeed(page);
    const id = await open(lif, app, 'Form live');
    await app.edit.pencil().click();
    await app.edit.title().fill('Typed');
    feed.hold();
    lif.update(id, { status: 'draft' });
    await app.edit.title().fill('Typed meanwhile');
    feed.release();
    await expect(app.edit.form().getByTestId('conflict-banner')).toBeVisible();
    await expect(app.edit.title()).toHaveValue('Typed meanwhile');
    await expect(app.edit.save()).toBeDisabled();
    await feed.caughtUp(lif, id);
    await app.edit.bannerButton('Keep mine').click();
    await expect.poll(metaOf(lif, id)).toContain('title: Typed meanwhile');
    await expect(app.edit.form()).toBeHidden();
  });

  test('a refused save keeps the form and the typed values and shows the server message; Cancel drops them', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', refusal('title is too long'));
    const id = await open(lif, app, 'Form refused');
    await app.edit.pencil().click();
    await app.edit.title().fill('Refused title');
    await app.edit.save().click();
    await expect(app.items.drawer()).toContainText('title is too long');
    await expect(app.edit.title()).toHaveValue('Refused title');
    expect(metaOf(lif, id)()).toContain('title: Form refused');
    await app.edit.cancel().click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect(app.items.drawerTitle('Form refused')).toBeVisible();
  });

  test('a refused save after Save created a new parent names the created parent', async ({ page, lif, app }) => {
    await answerWrites(page, 'UpdateItem', refusal('parent is not allowed'));
    await lif.create('Some epic', { type: 'epic' });
    const id = await open(lif, app, 'Child refused', { type: 'task' });
    await app.edit.pencil().click();
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('Fresh parent');
    await page.getByRole('option', { name: /Create “Fresh parent” as/ }).click();
    await app.edit.save().click();
    await expect(app.items.drawer()).toContainText(/The new parent “Fresh parent” \(\S+\) was created, but the change was not saved: parent is not allowed/);
    await expect(app.edit.form()).toBeVisible();
    expect(metaOf(lif, id)()).not.toContain('parent:');
  });

  test('an item that leaves the list under a pending change says so and keeps the change in the form', async ({ page, lif, app }) => {
    const id = await open(lif, app, 'Form gone');
    await app.edit.pencil().click();
    await app.edit.title().fill('Lost words');
    lif.run(['delete', '-f', id]);
    await expect(page.getByTestId('gone-banner')).toContainText('This item left the list (deleted or archived on disk). Your changes were not saved.');
    await expect(app.edit.save()).toBeDisabled();
    await expect(app.edit.title()).toHaveValue('Lost words');
    await expect(app.edit.title()).toHaveAttribute('readonly', '');
  });
});

// A window that crosses the width where the drawer docks must not mount the form anew (beans-ugtn): what is typed, the focus and the
// open controls of the form would go with it.
test.describe('a form and the dock width', () => {
  test.skip(({ viewport }) => viewport!.width < SIZES.tablet.width, 'a window of several widths');

  // The drawer docks from 1104 px with the open navigation and from 904 px with the collapsed one (below 1024 px).
  for (const { mode, from, widths } of [
    { mode: 'docked', from: 1150, widths: [1000, 890, 1150] },
    { mode: 'the sheet', from: 820, widths: [950, 1150, 700, 820] }
  ]) {
    for (const kind of ['Edit item', 'New item']) {
      test(`${kind} opened as ${mode} keeps its field, its text and the focus at ${widths.join(', ')} px`, async ({ page, lif, app }) => {
        const id = await lif.create('Resize me');
        await page.setViewportSize({ width: from, height: 900 });
        await app.goto(kind === 'New item' ? '/items?new=1' : `/items?item=${id}`);
        if (kind === 'Edit item') await app.edit.pencil().click();
        const title = page.getByRole('form', { name: kind }).getByRole('textbox', { name: 'Title' });
        await title.fill('Typed by hand');
        const field = (await title.elementHandle())!;
        for (const width of widths) {
          await page.setViewportSize({ width, height: 900 });
          // The page measures its area after the resize: two frames for the render that follows.
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          await page.waitForTimeout(200);
          expect(await field.evaluate((el) => [el === document.activeElement, (el as HTMLInputElement).value]), `at ${width} px`).toEqual([true, 'Typed by hand']);
        }
      });
    }
  }
});
