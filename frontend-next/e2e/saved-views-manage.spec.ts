import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Managing saved views against the real server: the menu of an entry, rename, move and drag, the home page and `/`, delete and Undo,
// in the sidebar and in the phone sheet.

interface View {
  id: string;
  name: string;
  query: string;
}
const ONE: View = { id: 'one', name: 'One', query: 'f.status=in-progress' };
const TWO: View = { id: 'two', name: 'Two', query: 'f.status=todo' };
const THREE: View = { id: 'three', name: 'Three', query: 'q=Vm' };

const file = (lifPath: string) => join(lifPath, 'views.yml');
const writeViews = (lifPath: string, views: View[], home = '') =>
  writeFileSync(file(lifPath), `${home && `home: ${home}\n`}views:\n${views.map((v) => `  - id: ${v.id}\n    name: ${JSON.stringify(v.name)}\n    query: ${JSON.stringify(v.query)}\n`).join('')}`);
const stored = (lifPath: string) => readFileSync(file(lifPath), 'utf-8');
/** The IDs in the order of the file. */
const order = (lifPath: string) => [...stored(lifPath).matchAll(/- id: (\S+)/g)].map((m) => m[1]);

const views = (page: Page) => page.getByRole('navigation', { name: 'Views' });
const names = (page: Page) => views(page).getByRole('link').locator('span[title]');
const entry = (page: Page, name: string) => views(page).getByRole('link', { name });
/** The entry of `name` marked as the home page, with whatever number it shows. */
const home = (page: Page, name: string) => views(page).getByRole('link', { name: new RegExp(`^${name}(,.*)? Home page$`) });
const dots = (page: Page, name: string) => page.getByRole('button', { name: `Actions for ${name}` });
const choice = (page: Page, name: string) => page.getByRole('menuitem', { name });
const box = (page: Page, name: string) => page.getByRole('textbox', { name: `New name of “${name}”` });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const message = (page: Page) => page.locator('#messages');
const run = async (page: Page, view: string, action: string) => {
  await dots(page, view).click();
  await choice(page, action).click();
};
/** The writes of the views sent from now on. */
const writes = (page: Page) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if ((request.postData() ?? '').includes('mutation SetViews')) sent.push(request.postData()!);
  });
  return sent;
};
const refuse = (page: Page, message_: string) =>
  page.route('**/api/graphql*', (route) =>
    (route.request().postData() ?? '').includes('mutation SetViews')
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: message_ }] }) })
      : route.continue()
  );

test.beforeEach(async ({ lif }) => {
  await lif.create('Vm Alpha', { status: 'todo' });
  await lif.create('Vm Beta', { status: 'in-progress' });
  writeViews(lif.lifPath, [ONE, TWO, THREE]);
});

test.describe('desk', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
  });

  test('every entry has dots after its link; the menu offers only what can happen; a closed sidebar offers no managing', async ({ page, app }) => {
    await app.goto('/items');
    await expect(dots(page, 'Two')).toHaveCSS('opacity', '1');
    const slot = dots(page, 'Two').locator('..');
    await expect(slot).toHaveCSS('opacity', '0');
    await entry(page, 'Two').hover();
    await expect(slot).toHaveCSS('opacity', '1');
    await entry(page, 'Two').focus();
    await page.keyboard.press('Tab');
    await expect(dots(page, 'Two')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem')).toHaveText(['Rename', 'Move up', 'Move down', 'Set as home page', 'Delete']);
    await page.keyboard.press('Escape');
    await expect(dots(page, 'Two')).toBeFocused();
    await dots(page, 'One').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Rename', 'Move down', 'Set as home page', 'Delete']);
    await expect(choice(page, 'Delete')).toHaveAttribute('data-appearance', 'danger');
    await page.keyboard.press('Escape');
    await dots(page, 'Three').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Rename', 'Move up', 'Set as home page', 'Delete']);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Collapse navigation' }).click();
    await page.getByRole('button', { name: 'Views' }).click();
    await expect(page.getByRole('dialog', { name: 'Views' }).getByRole('link')).toHaveCount(3);
    await expect(page.getByRole('button', { name: /^Actions for (One|Two|Three)$/ })).toHaveCount(0);
  });

  test('rename by the menu and F2: the old name selected, Enter saves, Escape closes the box only, the same name writes nothing', async ({ page, lif, app }) => {
    await app.goto('/items');
    const sent = writes(page);
    await run(page, 'Two', 'Rename');
    await expect(box(page, 'Two')).toBeFocused();
    expect(await box(page, 'Two').evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 3]);
    await page.keyboard.press('Enter');
    await expect(box(page, 'Two')).toBeHidden();
    await expect(dots(page, 'Two')).toBeFocused();
    expect(sent).toHaveLength(0);

    await app.items.row('Vm Alpha').click();
    await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
    await entry(page, 'Two').focus();
    await page.keyboard.press('F2');
    await expect(box(page, 'Two')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(box(page, 'Two')).toBeHidden();
    await expect(entry(page, 'Two')).toBeFocused();
    await expect(page).toHaveURL(/item=/);

    await page.keyboard.press('F2');
    await page.keyboard.type('one');
    await page.keyboard.press('Enter');
    await expect(views(page).getByRole('alert')).toHaveText('A view named “One” exists. Choose another name.');
    await expect(box(page, 'Two')).toBeFocused();
    await expect(box(page, 'Two')).toHaveValue('one');
    await box(page, 'Two').fill('  ');
    await page.keyboard.press('Enter');
    await expect(views(page).getByRole('alert')).toHaveText('Enter a name.');
    await box(page, 'Two').fill('x'.repeat(101));
    await page.keyboard.press('Enter');
    await expect(views(page).getByRole('alert')).toHaveText('A name has at most 100 characters.');
    // Leaving the box neither saves nor closes it.
    await page.keyboard.press('Tab');
    await expect(box(page, 'Two')).toHaveValue('x'.repeat(101));
    await box(page, 'Two').fill('Later');
    await page.keyboard.press('Enter');
    await expect(entry(page, 'Later')).toBeFocused();
    expect(stored(lif.lifPath)).toContain('Later');
    expect(order(lif.lifPath)).toEqual(['one', 'two', 'three']);
  });

  test('a refused rename keeps the box and its text; a conflict reloads the views', async ({ page, lif, app }) => {
    await app.goto('/items');
    await run(page, 'Two', 'Rename');
    writeViews(lif.lifPath, [{ ...ONE, name: 'Theirs' }, TWO, THREE]);
    await box(page, 'Two').fill('Mine');
    await page.keyboard.press('Enter');
    await expect(views(page).getByRole('alert')).toHaveText('The views changed elsewhere and were loaded again. Save once more to keep your change.');
    await expect(box(page, 'Two')).toHaveValue('Mine');
    await expect(entry(page, 'Theirs')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(entry(page, 'Mine')).toBeVisible();
    await refuse(page, 'the store is locked');
    await run(page, 'Mine', 'Rename');
    await box(page, 'Mine').fill('Other');
    await page.keyboard.press('Enter');
    await expect(views(page).getByRole('alert')).toContainText('Could not save the view: ');
    await expect(views(page).getByRole('alert')).toContainText('the store is locked');
  });

  test('move by menu, keys and drag: at once, announced, the same control keeps the focus; a drop elsewhere changes nothing', async ({ page, lif, app }) => {
    await app.goto('/items');
    await run(page, 'Two', 'Move up');
    await expect(names(page)).toHaveText([/^Two(,|$)/, /^One(,|$)/, /^Three(,|$)/]);
    await expect(dots(page, 'Two')).toBeFocused();
    await expect(page.getByText('“Two” is now 1 of 3.')).toBeAttached();
    await expect.poll(() => order(lif.lifPath)).toEqual(['two', 'one', 'three']);
    await entry(page, 'Two').focus();
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Alt+ArrowDown');
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Three(,|$)/, /^Two(,|$)/]);
    await expect(entry(page, 'Two')).toBeFocused();
    await expect.poll(() => order(lif.lifPath)).toEqual(['one', 'three', 'two']);
    await page.keyboard.press('Alt+ArrowDown');
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Three(,|$)/, /^Two(,|$)/]);

    const row = async (name: string) => (await entry(page, name).boundingBox())!;
    const drag = async (name: string, x: number, y: number) => {
      await entry(page, name).hover();
      // The managing part loads with the first mouse on an entry.
      await page.waitForLoadState('networkidle');
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 8 });
      await page.mouse.up();
    };
    const first = await row('One');
    await drag('Two', first.x + 20, first.y + 3);
    await expect(names(page)).toHaveText([/^Two(,|$)/, /^One(,|$)/, /^Three(,|$)/]);
    await expect.poll(() => order(lif.lifPath)).toEqual(['two', 'one', 'three']);
    const last = await row('Three');
    await drag('Two', last.x + 20, last.y + last.height - 3);
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Three(,|$)/, /^Two(,|$)/]);
    await expect.poll(() => order(lif.lifPath)).toEqual(['one', 'three', 'two']);
    const sent = writes(page);
    const heading = (await title(page).boundingBox())!;
    await drag('Two', heading.x + 5, heading.y + 5);
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Three(,|$)/, /^Two(,|$)/]);
    await expect(page).toHaveURL(/\/items$/);
    expect(sent).toHaveLength(0);
  });

  test('a move the server refuses comes back and says why; a conflict says what was not done', async ({ page, lif, app }) => {
    await app.goto('/items');
    await refuse(page, 'the store is locked');
    await run(page, 'Two', 'Move up');
    await expect(message(page)).toContainText('the store is locked');
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Two(,|$)/, /^Three(,|$)/]);
    await page.unroute('**/api/graphql*');
    for (const [action, said] of [
      ['Move up', 'not moved'],
      ['Set as home page', 'not set as home page'],
      ['Delete', 'not deleted']
    ]) {
      writeViews(lif.lifPath, [ONE, TWO, THREE, { id: `n${said.length}`, name: `New ${said.length}`, query: 'ready=1' }]);
      await run(page, 'Two', action!);
      await expect(message(page)).toContainText(`The views changed elsewhere and were loaded again. “Two” was ${said}.`);
      await expect(names(page)).toHaveCount(4);
      await expect(names(page).nth(1)).toHaveText(/^Two(,|$)/);
    }
  });

  test('home page: at most one, `/` opens it, without one or once it is gone `/` opens Items; Back leaves `/` behind', async ({ page, lif, app }) => {
    await app.goto('/items');
    await run(page, 'Two', 'Set as home page');
    await expect(message(page)).toContainText('The web UI now opens with “Two”.');
    await run(page, 'Three', 'Set as home page');
    await expect(home(page, 'Three')).toBeVisible();
    await expect(views(page).getByRole('img', { name: 'Home page' })).toHaveCount(1);
    expect(stored(lif.lifPath)).toContain('home: three');

    await app.goto('/trash');
    // `/` never names the plain list on its way to the home view.
    await page.addInitScript(() => {
      const seen = ((window as unknown as { titles: string[] }).titles = [] as string[]);
      new MutationObserver(() => {
        const now = document.querySelector('h1')?.textContent;
        if (now) seen.push(now);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await app.goto('/');
    await expect(title(page)).toHaveText('Three');
    await expect(page).toHaveURL(/q=Vm.*saved=three|saved=three/);
    expect(await page.evaluate(() => (window as unknown as { titles: string[] }).titles)).not.toContain('Items');
    await page.goBack();
    await expect(page).toHaveURL(/\/trash$/);
    // The brand link is "/" too.
    await run(page, 'Three', 'Remove as home page');
    await expect(message(page)).toContainText('The web UI now opens with Items.');
    await app.goto('/');
    await expect(title(page)).toHaveText('Items');
    await expect(page).toHaveURL(/\/items$/);

    writeViews(lif.lifPath, [ONE], 'gone');
    await app.goto('/');
    await expect(title(page)).toHaveText('Items');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('delete at once with Undo: name, place, list and home mark come back; the open view stays as a list under Items', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [ONE, TWO, THREE], 'two');
    await app.goto('/items?f.status=todo&saved=two');
    await expect(title(page)).toHaveText('Two');
    await run(page, 'Two', 'Delete');
    await expect(message(page)).toContainText('Deleted “Two”. The web UI now opens with Items.');
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Three(,|$)/]);
    await expect(entry(page, 'Three')).toBeFocused();
    await expect(title(page)).toHaveText('Items');
    await expect(page).toHaveURL(/\/items\?f\.status=todo$/);
    await expect(page.getByRole('main').getByRole('button', { name: 'Save view' })).toBeVisible();
    expect(stored(lif.lifPath)).not.toContain('home:');
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Restored “Two”.');
    await expect(home(page, 'Two')).toBeFocused();
    await expect(title(page)).toHaveText('Two');
    expect(order(lif.lifPath)).toEqual(['one', 'two', 'three']);
    expect(stored(lif.lifPath)).toContain('home: two');
    expect(stored(lif.lifPath)).toContain('f.status=todo');

    // By key, the last one: the focus goes to the one before; a view that is not open leaves the list alone.
    await entry(page, 'Three').focus();
    await page.keyboard.press('Delete');
    await expect(message(page)).toContainText('Deleted “Three”.');
    await expect(home(page, 'Two')).toBeFocused();
    await expect(title(page)).toHaveText('Two');
    // The name is taken meanwhile: Undo says so.
    writeViews(lif.lifPath, [ONE, TWO, { id: 'other', name: 'three', query: 'ready=1' }], 'two');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(entry(page, 'three')).toBeVisible();
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Could not restore “Three”: another view has this name.');
  });

  test('a server that refuses writes: every entry of the menu is off with that reason, also for the keys', async ({ page, app }) => {
    await page.route('**/api/graphql*', (route) =>
      (route.request().postData() ?? '').includes('mutation SetViews')
        ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) })
        : route.continue()
    );
    await app.goto('/items');
    await run(page, 'Two', 'Move up');
    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await expect(names(page)).toHaveText([/^One(,|$)/, /^Two(,|$)/, /^Three(,|$)/]);
    await dots(page, 'Two').click();
    for (const item of ['Rename', 'Move up', 'Move down', 'Set as home page', 'Delete']) {
      await expect(choice(page, item)).toHaveAttribute('aria-disabled', 'true');
      await expect(choice(page, item)).toHaveAccessibleDescription('The server refuses changes.');
    }
    await page.keyboard.press('Escape');
    await entry(page, 'Two').focus();
    await page.keyboard.press('Delete');
    await expect(message(page)).toContainText('The server refuses changes.');
    await expect(names(page)).toHaveCount(3);
  });

  test('a name typed for a view deleted elsewhere stays; saving once more brings the view back under it', async ({ page, lif, app }) => {
    await app.goto('/items');
    await run(page, 'Two', 'Rename');
    await box(page, 'Two').fill('Mine');
    writeViews(lif.lifPath, [ONE, THREE]);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(names(page)).toHaveCount(2);
    await expect(box(page, 'Two')).toHaveValue('Mine');
    await page.keyboard.press('Enter');
    await expect(entry(page, 'Mine')).toBeVisible();
    expect(order(lif.lifPath)).toEqual(['one', 'two', 'three']);
  });

  test('F2 and the arrows are the entry\'s alone, also for the first press', async ({ page, app }) => {
    await app.goto('/items');
    await page.evaluate(() => window.addEventListener('keydown', (event) => event.defaultPrevented && document.body.setAttribute('data-prevented', `${document.body.dataset.prevented ?? ''}${event.key} `)));
    await entry(page, 'Two').focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect(names(page)).toHaveText([/^Two(,|$)/, /^One(,|$)/, /^Three(,|$)/]);
    await page.keyboard.press('F2');
    await expect(box(page, 'Two')).toBeFocused();
    await expect(page.locator('body')).toHaveAttribute('data-prevented', 'ArrowUp F2 ');
  });

  test('the same name of a view deleted elsewhere writes nothing', async ({ page, lif, app }) => {
    await app.goto('/items');
    const sent = writes(page);
    await run(page, 'Two', 'Rename');
    writeViews(lif.lifPath, [ONE, THREE]);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(names(page)).toHaveCount(2);
    await expect(box(page, 'Two')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(box(page, 'Two')).toBeHidden();
    expect(sent).toHaveLength(0);
    expect(order(lif.lifPath)).toEqual(['one', 'three']);
  });

  test('without a connection every entry of the menu is off with the reason, and the keys say it', async ({ page, lif, app }) => {
    await app.goto('/items');
    await dots(page, 'Two').hover();
    await dots(page, 'Two').click();
    await expect(choice(page, 'Rename')).toBeVisible();
    await lif.stopServer();
    await expect(choice(page, 'Rename')).toHaveAttribute('aria-disabled', 'true', { timeout: 15_000 });
    for (const item of ['Rename', 'Move up', 'Move down', 'Set as home page', 'Delete']) await expect(choice(page, item)).toHaveAccessibleDescription('Changes are paused until the connection is back.');
    await page.keyboard.press('Escape');
    await entry(page, 'Two').focus();
    await page.keyboard.press('F2');
    await expect(message(page)).toContainText('Changes are paused until the connection is back.');
    await expect(box(page, 'Two')).toBeHidden();
    await lif.startServer();
  });
});

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('the message of a delete stands on every page, and its ten seconds run on there', async ({ page, app }) => {
    await page.clock.install();
    await app.goto('/items');
    await page.getByRole('main').getByRole('button', { name: 'Views' }).click();
    await run(page, 'Two', 'Delete');
    await expect(message(page)).toContainText('Deleted “Two”.');
    await page.getByRole('link', { name: 'Trash' }).click();
    await expect(page).toHaveURL(/\/trash$/);
    await expect(message(page)).toContainText('Deleted “Two”.');
    await page.clock.fastForward(12_000);
    await expect(message(page)).toBeEmpty();
    await page.getByRole('link', { name: 'Items' }).click();
    await expect(page.getByRole('main').getByRole('button', { name: 'Views' })).toBeVisible();
    await expect(message(page)).toBeEmpty();
  });

  test('the sheet has the same menu above it: Rename and Move keep it open, Delete closes it and offers Undo', async ({ page, lif, app }) => {
    await app.goto('/items');
    const opener = page.getByRole('main').getByRole('button', { name: 'Views' });
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'Views' });
    await expect(dots(page, 'Two').locator('..')).toHaveCSS('opacity', '1');
    const target = (await dots(page, 'Two').boundingBox())!;
    expect([Math.round(target.width), Math.round(target.height)]).toEqual([44, 44]);
    await dots(page, 'Two').click();
    await expect(page.getByRole('menuitem')).toHaveText(['Rename', 'Move up', 'Move down', 'Set as home page', 'Delete']);
    await choice(page, 'Move up').click();
    await expect(sheet.getByRole('link').locator('span[title]')).toHaveText([/^Items/, /^Two/, /^One/, /^Three/]);
    await run(page, 'Two', 'Rename');
    await expect(box(page, 'Two')).toBeFocused();
    await box(page, 'Two').fill('Later');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(dots(page, 'Later')).toBeFocused();
    await run(page, 'Later', 'Rename');
    await page.keyboard.press('Escape');
    await expect(box(page, 'Later')).toBeHidden();
    await expect(sheet).toBeVisible();
    await run(page, 'Later', 'Delete');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(message(page)).toContainText('Deleted “Later”.');
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Restored “Later”.');
    expect(order(lif.lifPath)).toEqual(['two', 'one', 'three']);
  });
});
