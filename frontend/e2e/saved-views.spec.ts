import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './app';
import { ItemToolbarPage } from './pages';

// Saved views against the real server: the sidebar section, the title line with its saves, and the phone line and sheet. A view is
// written into views.yml of the store, as a pull would bring it.

interface View {
  id: string;
  name: string;
  query: string;
}
const DOING: View = { id: 'doing', name: 'In progress', query: 'f.status=in-progress' };
const TODO: View = { id: 'todo', name: 'Next up', query: 'f.status=todo' };
const TREE: View = { id: 'tree', name: 'Roadmap', query: 'view=roadmap' };

const file = (lifPath: string) => join(lifPath, 'views.yml');
const writeViews = (lifPath: string, views: View[], home = '') =>
  writeFileSync(file(lifPath), `${home && `home: ${home}\n`}views:${views.length ? '' : ' []'}\n${views.map((v) => `  - id: ${v.id}\n    name: ${JSON.stringify(v.name)}\n    query: ${JSON.stringify(v.query)}\n`).join('')}`);
const stored = (lifPath: string) => readFileSync(file(lifPath), 'utf-8');

const toolbar = (page: Page) => new ItemToolbarPage(page);
const views = (page: Page) => page.getByRole('navigation', { name: 'Views' });
const entry = (page: Page, name: string) => views(page).getByRole('link', { name });
const places = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const button = (page: Page, name: string) => page.getByRole('main').getByRole('button', { name, exact: true });
/** The mark inside the title button. */
const changed = (page: Page) => page.locator('main h1').getByText('Changed', { exact: true });
const titleButton = (page: Page) => page.locator('main h1 button');
const choice = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
/** Opens the menu at the title and picks an entry. */
const pick = async (page: Page, name: string) => {
  await titleButton(page).click();
  await choice(page, name).click();
};
/** Every entry of the open view that writes is off and says why; the menu is closed again. */
const offWith = async (page: Page, reason: string) => {
  await titleButton(page).click();
  for (const name of [/^Save(?! as)/, /^Save as new view/, /^Rename/, /home page/, /^Delete/]) await expect(page.getByRole('menuitem', { name })).toHaveAccessibleDescription(reason);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
};
const message = (page: Page) => page.locator('#messages');
const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name of the new view' });
/** The view string of the address: its query without the open item. */
const param = (page: Page) => {
  const search = new URL(page.url()).searchParams;
  search.delete('item');
  return search.toString();
};
const top = async (locator: Locator) => Math.round((await locator.boundingBox())!.y);
const height = async (locator: Locator) => Math.round((await locator.boundingBox())!.height);
/** A focus of the window, which reloads the views. */
const refocus = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

test.beforeEach(async ({ lif }) => {
  await lif.create('Sv Alpha', { status: 'todo' });
  await lif.create('Sv Beta', { status: 'in-progress' });
});

test.describe('desk', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'desk only');
  });

  test('a form opened from a view with checked rows: Back keeps both, and another view asks before unsaved text is lost', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [TODO, DOING]);
    await app.goto('/items');
    await entry(page, 'Next up').click();
    await expect(title(page)).toHaveText('Next up');
    await app.bulk.box('Sv Alpha').check();
    // While rows are checked a click toggles a row: the menu is the way in.
    const edit = async () => {
      await app.items.rowMenu('Sv Alpha').click();
      await app.items.menuEntry('Edit').click();
      await expect(app.edit.form()).toBeVisible();
    };
    await edit();
    // The form has the whole width: nothing of the list lies over its foot.
    await app.edit.title().fill('Sv Alpha, typed');
    await app.edit.save().click({ trial: true });
    await app.edit.cancel().click({ trial: true });
    await entry(page, 'In progress').click();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(app.edit.title()).toHaveValue('Sv Alpha, typed');
    await page.goBack();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect(title(page)).toHaveText('Next up');
    await expect(app.bulk.box('Sv Alpha')).toBeChecked();
    await edit();
    await app.edit.title().fill('Sv Alpha, typed again');
    await entry(page, 'In progress').click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(title(page)).toHaveText('In progress');
    await expect(app.edit.form()).toHaveCount(0);
  });

  test('a project without views.yml has the starter views; opening one marks it and only it, Items leaves it', async ({ page, app }) => {
    await app.goto('/items');
    await expect(views(page).locator('a span[title]')).toHaveText([/^Ready(,|$)/, /^In progress(,|$)/, /^Roadmap(,|$)/]);
    await expect(places(page).getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    await app.items.row('Sv Beta').click();
    await entry(page, 'In progress').click();
    await expect(title(page)).toHaveText('In progress');
    expect(param(page)).toBe('f.status=in-progress&saved=in-progress');
    expect(new URL(page.url()).searchParams.getAll('item')).toEqual([]);
    await expect(app.items.row('Sv Alpha')).toBeHidden();
    await expect(entry(page, 'In progress')).toHaveAttribute('aria-current', 'page');
    await expect(places(page).locator('[aria-current=page]')).toHaveCount(0);
    await expect(changed(page)).toBeHidden();
    await places(page).getByRole('link', { name: 'Items' }).click();
    await expect(title(page)).toHaveText('Items');
    await expect(places(page).getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    await expect(views(page).locator('[aria-current=page]')).toHaveCount(0);
    await expect(app.items.row('Sv Alpha')).toBeVisible();
  });

  test('rows are low, a long name is cut and whole in its tooltip, icons say the filter, the home view has a house; only the views scroll', async ({ page, lif, app }) => {
    const long = 'Everything that blocks the release of the web interface';
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, name: `Number ${i}`, query: 'q=zz' }));
    writeViews(lif.lifPath, [DOING, { id: 'ready', name: 'Ready', query: 'ready=1' }, TREE, { id: 'long', name: long, query: 'q=sv' }, ...many], 'doing');
    await app.goto('/items');
    await expect(entry(page, long)).toBeVisible();
    expect(await height(entry(page, 'Ready'))).toBeLessThan(await height(places(page).getByRole('link', { name: 'Items' })));
    const name = entry(page, long).locator('span[title]');
    await expect(name).toHaveAttribute('title', long);
    expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(entry(page, 'In progress').getByRole('img', { name: 'Home page' })).toBeVisible();
    const glyph = (view: string) => entry(page, view).locator('svg').first().getAttribute('data-glyph');
    expect(await glyph('In progress')).toBe('StatusHalf');
    expect(await glyph('Ready')).toContain('CirclePlay');
    expect(await glyph('Roadmap')).toBe('Flag');
    expect(await glyph(long)).toContain('ListTodo');
    // The places and the app settings stay; the last view scrolls into sight when it opens.
    const settings = page.getByRole('button', { name: 'App settings' });
    const before = await top(settings);
    await expect(entry(page, 'Number 29')).not.toBeInViewport();
    await app.goto('/items?q=zz&saved=n29');
    await expect(entry(page, 'Number 29')).toBeInViewport();
    expect(await top(settings)).toBe(before);
    await expect(places(page).getByRole('link', { name: 'Items' })).toBeInViewport();
  });

  test('a link that names a view never names the plain list while the views load', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await page.route(/graphql.*Views|graphql$/, async (route) => {
      if (/Views/.test(route.request().url() + (route.request().postData() ?? ''))) await new Promise((r) => setTimeout(r, 600));
      await route.continue();
    });
    await page.addInitScript(() => {
      const seen = ((window as unknown as { titles: string[] }).titles = [] as string[]);
      new MutationObserver(() => {
        const now = document.querySelector('h1')?.textContent;
        if (now) seen.push(now);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await app.goto('/items?f.status=in-progress&saved=doing');
    await expect(title(page)).toHaveText('In progress');
    expect(await page.evaluate(() => (window as unknown as { titles: string[] }).titles)).not.toContain('Items');
  });

  test('a view saved after one status is checked by hand takes the icon of that status', async ({ page, app }) => {
    await app.goto('/items');
    const filter = toolbar(page);
    await filter.openField('Status');
    await filter.allBox().click();
    await filter.valueBox('in-progress').click();
    await expect(app.items.row('Sv Alpha')).toBeHidden();
    await page.keyboard.press('Escape');
    await pick(page, 'Save as new view…');
    await nameBox(page).fill('Mine');
    await page.keyboard.press('Enter');
    await expect(entry(page, 'Mine')).toBeVisible();
    await expect(entry(page, 'Mine').locator('svg').first()).toHaveAttribute('data-glyph', 'StatusHalf');
  });

  test('digits open the view at that place, not while typing; a closed sidebar lists the views behind one button', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO], 'todo');
    await app.goto('/items');
    await expect(entry(page, 'In progress')).toBeVisible();
    await page.keyboard.press('2');
    await expect(title(page)).toHaveText('Next up');
    await page.keyboard.press('9');
    await expect(title(page)).toHaveText('Next up');
    // Under a modal dialog the keys are its own.
    await page.getByRole('button', { name: 'Keys and legend' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('1');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(title(page)).toHaveText('Next up');
    const box = await toolbar(page).openSearch();
    await box.fill('');
    await box.press('1');
    await expect(box).toHaveValue('1');
    await expect(title(page)).toHaveText('Next up Changed');
    await page.getByRole('button', { name: 'Collapse navigation' }).click();
    await page.getByRole('button', { name: 'Expand navigation' }).focus();
    await page.keyboard.press('1');
    await expect(title(page)).toHaveText('In progress');
    const opener = views(page).getByRole('button', { name: 'Views' });
    await opener.click();
    const panel = page.getByRole('dialog', { name: 'Views' });
    await expect(panel.locator('a span[title]')).toHaveText([/^In progress(,|$)/, /^Next up(,|$)/]);
    await expect(panel.getByRole('img', { name: 'Home page' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.click();
    await panel.getByRole('link', { name: 'Next up' }).click();
    await expect(panel).toBeHidden();
    await expect(title(page)).toHaveText('Next up');
  });

  test('a changed view: the mark in the title and three entries; Save writes and Undo puts the old definition back; Discard leaves no trace', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await expect(title(page)).toHaveText('In progress');
    await expect(changed(page)).toBeHidden();
    const row = app.items.row('Sv Beta');
    await expect(row).toBeVisible();
    // The title line keeps its height when "Changed" comes: the bar below it does not move.
    const search = page.getByRole('button', { name: /^(Search this list|Close search)$/ });
    const before = await top(search);
    // The open item is no difference.
    await row.click();
    await expect(page).toHaveURL(/item=/);
    await expect(changed(page)).toBeHidden();
    await page.keyboard.press('Escape');
    await toolbar(page).openSearch().then((box) => box.fill('Sv'));
    await expect(changed(page)).toBeVisible();
    expect(await top(search)).toBe(before);
    await expect(titleButton(page)).toHaveAccessibleName('In progress, changed');
    await expect(entry(page, 'In progress')).toHaveAttribute('aria-current', 'page');
    // Back to equal by hand.
    await toolbar(page).search().fill('');
    await expect(changed(page)).toBeHidden();
    await toolbar(page).search().fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    await expect(changed(page)).toBeHidden();
    // The focus is on the list again.
    await expect(page.getByRole('grid', { name: 'Items' }).locator(':focus')).toHaveCount(1);
    expect(stored(lif.lifPath)).toContain('q=Sv');
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Restored “In progress”.');
    await expect(changed(page)).toBeVisible();
    expect(stored(lif.lifPath)).not.toContain('q=Sv');
    await pick(page, 'Discard changes');
    await expect(changed(page)).toBeHidden();
    expect(param(page)).toBe('f.status=in-progress&saved=doing');
    // A press on the open, changed view does the same.
    await toolbar(page).search().fill('Alpha');
    await expect(changed(page)).toBeVisible();
    await entry(page, 'In progress').click();
    await expect(changed(page)).toBeHidden();
    expect(stored(lif.lifPath)).not.toContain('q=');
  });

  test('a new view from a narrowed list: empty focused box, refusals keep the text, Escape closes without a change', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items');
    await expect(entry(page, 'In progress')).toBeVisible();
    await titleButton(page).click();
    await expect(choice(page, 'Save as new view…')).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: /Save as new view/ })).toHaveAccessibleDescription('Filter, sort or switch the view first.');
    await page.keyboard.press('Escape');
    await (await toolbar(page).openSearch()).fill('Alpha');
    await app.items.row('Sv Alpha').click();
    // The drawer takes the focus once it is there.
    await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
    await pick(page, 'Save as new view…');
    await expect(nameBox(page)).toBeFocused();
    await expect(nameBox(page)).toHaveValue('');
    await nameBox(page).press('Escape');
    await expect(nameBox(page)).toBeHidden();
    await expect(titleButton(page)).toBeFocused();
    // Escape closed the box only: the search and the open item stay.
    expect(param(page)).toBe('q=Alpha');
    await expect(page).toHaveURL(/item=/);
    await pick(page, 'Save as new view…');
    for (const [name, reason] of [
      ['   ', 'Enter a name.'],
      ['x'.repeat(101), 'A name has at most 100 characters.'],
      ['  IN PROGRESS ', 'A view named “In progress” exists. Choose another name.'],
      ['a‮b', 'Could not save the view:']
    ] as const) {
      await nameBox(page).fill(name);
      await nameBox(page).press('Enter');
      await expect(page.getByRole('main').getByRole('alert')).toContainText(reason);
      await expect(nameBox(page)).toHaveValue(name);
      await expect(nameBox(page)).toBeFocused();
    }
    await nameBox(page).fill(' Alphas ');
    await button(page, 'Save new view').click();
    await expect(title(page)).toHaveText('Alphas');
    await expect(message(page)).toContainText('Saved the new view “Alphas”.');
    await expect(views(page).locator('a span[title]')).toHaveText([/^In progress(,|$)/, /^Alphas(,|$)/]);
    await expect(entry(page, 'Alphas')).toHaveAttribute('aria-current', 'page');
    await expect(changed(page)).toBeHidden();
    expect(stored(lif.lifPath)).toContain('name: Alphas');
    // Save as new view keeps the original as it is.
    await toolbar(page).search().fill('Beta');
    await pick(page, 'Save as new view…');
    await nameBox(page).fill('Betas');
    await nameBox(page).press('Enter');
    await expect(title(page)).toHaveText('Betas');
    expect(stored(lif.lifPath)).toContain('q=Alpha');
  });

  test('a change from elsewhere: a conflict keeps list, buttons and name; a focus reloads and says what happened', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    const conflict = page.getByRole('main').getByText('The views changed elsewhere and were loaded again. Save once more to keep your change.');
    writeViews(lif.lifPath, [DOING, { ...TODO, name: 'Later' }]);
    await pick(page, 'Save');
    await expect(conflict).toBeVisible();
    await expect(entry(page, 'Later')).toBeVisible();
    await expect(changed(page)).toBeVisible();
    await expect(app.items.row('Sv Beta')).toBeVisible();
    await pick(page, 'Save as new view…');
    await nameBox(page).fill('Mine');
    writeViews(lif.lifPath, [DOING]);
    await nameBox(page).press('Enter');
    await expect(conflict).toBeVisible();
    await expect(nameBox(page)).toHaveValue('Mine');
    await nameBox(page).press('Enter');
    await expect(title(page)).toHaveText('Mine');

    writeViews(lif.lifPath, [{ ...DOING, query: 'f.status=todo' }]);
    await entry(page, 'In progress').click();
    await refocus(page);
    await expect(message(page)).toContainText('“In progress” was changed elsewhere. “Discard changes” loads the new version.');
    await expect(changed(page)).toBeVisible();
    await expect(app.items.row('Sv Beta')).toBeVisible();
    await pick(page, 'Discard changes');
    await expect(app.items.row('Sv Alpha')).toBeVisible();

    writeViews(lif.lifPath, []);
    await refocus(page);
    await expect(message(page)).toContainText('“In progress” was deleted elsewhere. The list keeps its filters.');
    await expect(title(page)).toHaveText('Items');
    await expect(titleButton(page)).toHaveAccessibleName('Items');
    expect(param(page)).toBe('f.status=todo');
    await expect(views(page)).toContainText('No views yet. Filter the list and choose “Save as new view…”.');
  });

  test('a value the project no longer has is taken out and named, a tag stays; an unknown view is the plain list', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [{ id: 'old', name: 'Old', query: 'f.status=on-hold&f.status=todo&x.type=spike' }, { id: 'tag', name: 'Tagged', query: 'f.tags=nobody' }]);
    await app.goto('/items?f.status=on-hold&f.status=todo&x.type=spike&saved=old');
    await expect(page.getByRole('main').getByText('“on-hold” and “spike” no longer exist and were taken out of this view. Save to repair it.')).toBeVisible();
    await expect(changed(page)).toBeVisible();
    await expect(app.items.row('Sv Alpha')).toBeVisible();
    expect(param(page)).toBe('f.status=todo&saved=old');
    await pick(page, 'Save');
    await expect(changed(page)).toBeHidden();
    await entry(page, 'Tagged').click();
    await expect(page.getByText('Nothing in 2 items matches “Tagged”.')).toBeVisible();
    await expect(changed(page)).toBeHidden();
    expect(param(page)).toBe('f.tags=nobody&saved=tag');
    await app.goto('/items?f.status=todo&saved=gone');
    await expect(entry(page, 'Old')).toBeVisible();
    await expect(title(page)).toHaveText('Items');
    await titleButton(page).click();
    await expect(choice(page, 'Save as new view…')).toBeEnabled();
    await expect(page.getByRole('menuitem')).toHaveCount(1);
    await expect(app.items.row('Sv Beta')).toBeHidden();
    expect(param(page)).toBe('f.status=todo');
  });

  test('an open view that matches nothing: Edit filter, Clear search, and Discard once changed', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [{ id: 'none', name: 'None', query: 'f.priority=critical' }, { id: 'text', name: 'Text', query: 'q=zzzzqq' }]);
    await app.goto('/items?f.priority=critical&saved=none');
    await expect(page.getByText('Nothing in 2 items matches “None”.')).toBeVisible();
    await page.getByRole('button', { name: 'Edit filter' }).click();
    const menu = page.getByRole('dialog');
    await expect(menu).toBeVisible();
    await expect(menu.locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(page.getByText('Nothing in 2 items matches your changes to “None”.')).toBeVisible();
    await page.getByTestId('found-nothing').getByRole('button', { name: 'Discard changes' }).click();
    await expect(page.getByText('Nothing in 2 items matches “None”.')).toBeVisible();
    await entry(page, 'Text').click();
    await expect(page.getByText('Nothing in 2 items matches “Text”.')).toBeVisible();
    await expect(page.getByTestId('found-nothing').getByRole('button')).toHaveText(['Search everywhere', 'Clear search']);
  });

  test('unreadable views: the section says why and offers Try again, the title has no menu, items work', async ({ page, lif, app }) => {
    writeFileSync(file(lif.lifPath), 'views: [\n');
    await app.goto('/items?q=Sv');
    await expect(views(page).getByRole('alert')).toContainText('The views could not be loaded:');
    await expect(views(page).getByRole('alert')).toContainText('views.yml is malformed');
    await expect(app.items.row('Sv Alpha')).toBeVisible();
    await expect(titleButton(page)).toHaveCount(0);
    writeViews(lif.lifPath, [TODO]);
    await views(page).getByRole('button', { name: 'Try again' }).click();
    await expect(entry(page, 'Next up')).toBeVisible();
    await expect(titleButton(page)).toBeVisible();
  });

  test('the list does not wait for the views; the section shows its heading only until they come', async ({ page, app }) => {
    // Promise.withResolvers is not in the TypeScript lib of the specs.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/graphql*', async (route) => {
      // urql sends a short query as GET.
      if (/operationName(=|":")Views\b/.test(`${route.request().url()} ${route.request().postData() ?? ''}`)) await held;
      await route.continue();
    });
    await app.goto('/items');
    await expect(app.items.row('Sv Alpha')).toBeVisible();
    await expect(views(page).getByRole('heading', { name: 'Views' })).toBeVisible();
    await expect(views(page).getByRole('listitem')).toHaveCount(0);
    answer();
    await expect(views(page).getByRole('listitem')).toHaveCount(3);
  });

  test('without a connection the saves are off with the reason; open and Discard work', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    // The menu loads with the first change; the server goes once it is there.
    await page.waitForLoadState('networkidle');
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale', { timeout: 15_000 });
    await offWith(page, 'Changes are paused until the connection is back.');
    await pick(page, 'Discard changes');
    await expect(changed(page)).toBeHidden();
    await entry(page, 'Next up').click();
    await expect(title(page)).toHaveText('Next up');
    // The connection returns: the views are read again.
    writeViews(lif.lifPath, [DOING, { ...TODO, name: 'Later' }]);
    await lif.startServer();
    await expect(entry(page, 'Later')).toBeVisible({ timeout: 15_000 });
  });

  test('a server that refuses writes: the saves are off with the reason, open and Discard work', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await page.route('**/api/graphql*', (route) =>
      (route.request().postData() ?? '').includes('mutation SetViews')
        ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'forbidden' }] }) })
        : route.continue()
    );
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    await expect(app.connection.root()).toHaveAttribute('data-state', 'read-only');
    await offWith(page, 'The server refuses changes.');
    await pick(page, 'Discard changes');
    await expect(changed(page)).toBeHidden();
    await entry(page, 'Next up').click();
    await expect(title(page)).toHaveText('Next up');
  });

  for (const save of ['Save', 'Save as new view'] as const) {
    test(`a reload while the write part still loads does not let "${save}" drop a view added elsewhere`, async ({ page, lif, app }) => {
      writeViews(lif.lifPath, [DOING]);
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route('**/assets/mutator-*.js', async (route) => {
        await held;
        await route.continue();
      });
      await app.goto('/items?f.status=in-progress&saved=doing');
      await (await toolbar(page).openSearch()).fill('Sv');
      await pick(page, save === 'Save' ? save : 'Save as new view…');
      if (save !== 'Save') {
        await nameBox(page).fill('Mine');
        await nameBox(page).press('Enter');
      }
      writeViews(lif.lifPath, [DOING, TODO]);
      await refocus(page);
      await expect(entry(page, 'Next up')).toBeVisible();
      release();
      await expect(page.getByRole('main').getByText('The views changed elsewhere and were loaded again. Save once more')).toBeVisible();
      await expect(entry(page, 'Next up')).toBeVisible();
      expect(stored(lif.lifPath)).toContain('Next up');
      expect(stored(lif.lifPath)).not.toContain('q=Sv');
    });
  }

  test('Undo of Save keeps a definition another one has written since', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    // The saved view is no longer the open one, so a reload says nothing about it and the message with Undo stays.
    await entry(page, 'Next up').click();
    await expect(title(page)).toHaveText('Next up');
    writeViews(lif.lifPath, [{ ...DOING, name: 'Theirs', query: 'f.status=todo' }, TODO]);
    await refocus(page);
    await expect(entry(page, 'Theirs')).toBeVisible();
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Could not restore “In progress”: the view was changed elsewhere.');
    expect(stored(lif.lifPath)).toContain('f.status=todo"');
  });

  test('Save into a view deleted elsewhere says that it was deleted', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    writeViews(lif.lifPath, [TODO]);
    await pick(page, 'Save');
    await expect(message(page)).toContainText('“In progress” was deleted elsewhere. The list keeps its filters.');
    await expect(title(page)).toHaveText('Items');
    await titleButton(page).click();
    await expect(choice(page, 'Save as new view…')).toBeEnabled();
    await expect(page.getByRole('menuitem')).toHaveCount(1);
    await expect(page.getByText('Save once more')).toBeHidden();
  });

  test('"Changed" does not depend on the width of the list: a docked drawer brings and takes nothing', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await page.setViewportSize({ width: 1150, height: 720 });
    // The columns a narrow list hides anyway, said in the address: a change at any width.
    await app.goto('/items?f.status=in-progress&hide=type&hide=blocked&hide=priority&hide=id&hide=tags&saved=doing');
    await expect(changed(page)).toBeVisible();
    await app.items.row('Sv Beta').click();
    await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
    await expect(changed(page)).toBeVisible();
    await app.goto('/items?f.status=in-progress&saved=doing');
    await expect(title(page)).toHaveText('In progress');
    await app.items.row('Sv Beta').click();
    await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
    await expect(changed(page)).toBeHidden();
  });

  test('one message at a time: the next one takes the place of the one before, whoever says it', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await app.items.rowMenu('Sv Beta').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    await expect(message(page)).toContainText('Moved “Sv Beta” to the trash.');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    await expect(message(page).getByRole('button', { name: 'Dismiss' })).toHaveCount(1);
  });

  test('a name typed for a view deleted elsewhere stays in its box with the conflict text', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save as new view…');
    await nameBox(page).fill('Mine');
    writeViews(lif.lifPath, [TODO]);
    await nameBox(page).press('Enter');
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('The views changed elsewhere and were loaded again. Save once more to keep your change.');
    await expect(nameBox(page)).toHaveValue('Mine');
    await nameBox(page).press('Enter');
    await expect(title(page)).toHaveText('Mine');
    expect(stored(lif.lifPath)).toContain('Mine');
  });

  test('a change from elsewhere waits while a message offers Undo', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    writeViews(lif.lifPath, [{ ...DOING, name: 'Theirs', query: 'f.status=todo' }]);
    await refocus(page);
    await expect(title(page)).toHaveText('Theirs Changed');
    await expect(message(page)).toContainText('Saved “In progress”.');
    await expect(message(page)).not.toContainText('changed elsewhere');
    await message(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(message(page)).toContainText('“Theirs” was changed elsewhere. “Discard changes” loads the new version.');
  });

  test('a failed Undo of a delete is said, also once another message has taken its place', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/graphql*', async (route) => {
      if (!(route.request().postData() ?? '').includes('mutation RestoreItem')) return route.continue();
      await held;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'the store is locked' }] }) });
    });
    await app.goto('/items?f.status=in-progress&saved=doing');
    await app.items.rowMenu('Sv Beta').click();
    await app.items.menuEntry('Delete').click();
    await app.items.deleteDialog().getByRole('button', { name: 'Move to trash' }).click();
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    release();
    await message(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(message(page)).toContainText('Could not restore “Sv Beta”: ');
  });

  test('the same words said again are a new message with its own ten seconds', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await page.clock.install();
    await app.goto('/items?f.status=in-progress&saved=doing');
    const search = await toolbar(page).openSearch();
    await search.fill('Sv');
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
    await page.clock.fastForward(7_000);
    await search.fill('Sv B');
    await pick(page, 'Save');
    await expect(changed(page)).toBeHidden();
    await page.clock.fastForward(5_000);
    await expect(message(page).getByRole('button', { name: 'Undo' })).toBeVisible();
    await page.clock.fastForward(6_000);
    await expect(message(page)).toBeEmpty();
  });

  test('a message keeps its time while the pointer or the focus is on it, and the rest of it runs on after', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await page.clock.install();
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save');
    const undo = message(page).getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await page.clock.fastForward(4_000);
    await undo.hover();
    await page.clock.fastForward(20_000);
    await expect(undo).toBeVisible();
    await undo.focus();
    await page.mouse.move(0, 0);
    await page.clock.fastForward(20_000);
    await expect(undo).toBeVisible();
    await undo.blur();
    await page.clock.fastForward(4_000);
    await expect(undo).toBeVisible();
    await page.clock.fastForward(3_000);
    await expect(message(page)).toBeEmpty();
  });

  test('a long name: two lines at most with the mark and the chevron whole; the name box stands in place of the title', async ({ page, lif, app }) => {
    const long = `Wide words wrap: ${'WWWWWWW '.repeat(10)}`.trim();
    writeViews(lif.lifPath, [{ ...DOING, name: long }]);
    await page.setViewportSize({ width: 1024, height: 800 });
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    const name = titleButton(page).locator('[data-view-name]');
    const line = await name.evaluate((el) => Number.parseFloat(getComputedStyle(el).lineHeight));
    expect(await height(name)).toBeLessThanOrEqual(2 * line + 1);
    expect(await name.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await name.hover();
    await expect(name).toHaveAttribute('title', long);
    for (const part of [changed(page), titleButton(page).locator('svg')]) expect(await part.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(titleButton(page).locator('svg')).toBeInViewport();
    await pick(page, 'Save as new view…');
    const label = page.getByText('Name of the new view', { exact: true });
    await expect(nameBox(page)).toBeFocused();
    await expect(titleButton(page)).toHaveCount(0);
    const middle = async (locator: Locator) => Math.round(await locator.boundingBox().then((b) => b!.y + b!.height / 2));
    expect(Math.abs((await middle(label)) - (await middle(nameBox(page))))).toBeLessThanOrEqual(2);
    expect(Math.abs((await middle(button(page, 'Cancel'))) - (await middle(nameBox(page))))).toBeLessThanOrEqual(2);
    await button(page, 'Cancel').click();
    await expect(titleButton(page)).toBeFocused();
  });

  test('checked rows: the title line of a changed view stays above the bar and no row moves', async ({ page, app }) => {
    await app.goto('/items?f.status=in-progress&saved=in-progress');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    const row = app.items.row('Sv Beta');
    const before = await top(row);
    await app.bulk.box('Sv Beta').check();
    await expect(app.bulk.action('Status')).toBeVisible();
    await expect(changed(page)).toBeVisible();
    expect(await top(row)).toBe(before);
    // Opening another view starts with no row checked, although the row is in it too; the bar gives the toolbar back.
    await entry(page, 'Ready').click();
    await entry(page, 'In progress').click();
    await expect(title(page)).toHaveText('In progress');
    await expect(app.bulk.box('Sv Beta')).not.toBeChecked();
    await expect(app.bulk.action('Status')).toBeHidden();
  });
});

/** Both widths: 1440 and 390. */
test.describe('title menu', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    if (testInfo.project.name !== 'phone') await page.setViewportSize({ width: 1440, height: 900 });
  });
  /** The buttons of the title line, by name. */
  const line = (page: Page) => page.locator('main h1').locator('xpath=../..').getByRole('button');

  test('criterion 11: a list that differs shows the filled mark, and the menu offers Save, Save as new view and Discard changes', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(titleButton(page)).toHaveAccessibleName('In progress, changed');
    await expect(titleButton(page)).toHaveAttribute('aria-haspopup', 'menu');
    expect(await changed(page).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await expect(page.getByRole('main').getByRole('status').filter({ hasText: /^Changed$/ })).toHaveCount(1);
    await titleButton(page).click();
    await expect(page.getByRole('menuitem')).toHaveText(['Save', 'Save as new view…', 'Discard changes', 'Rename…', 'Set as home page', 'Delete']);
  });

  test('criterion 12: while nothing differs the title line holds only the title button, on a phone Views, and New item', async ({ page, lif, app }, testInfo) => {
    writeViews(lif.lifPath, [DOING]);
    const views_ = testInfo.project.name === 'phone' ? ['Views'] : [];
    for (const [address, name] of [
      ['/items?f.status=in-progress&saved=doing', 'In progress'],
      ['/items', 'Items']
    ]) {
      await app.goto(address);
      await expect(titleButton(page)).toHaveAccessibleName(name);
      // A short name is one line: the button does not squeeze its own text.
      const text = titleButton(page).locator('[data-view-name]');
      expect(await height(text)).toBeLessThan(40);
      await text.hover();
      await expect(text).toHaveAttribute('title', '');
      await expect(line(page)).toHaveCount(2 + views_.length);
      for (const [i, button_] of [name, ...views_, 'New item'].entries()) await expect(line(page).nth(i)).toHaveAccessibleName(button_);
      await expect(changed(page)).toHaveCount(0);
    }
  });

  test('criterion 13: while saving is off the entries say why and Discard changes works', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    // The menu loads with the first change; the server goes once it is there.
    await page.waitForLoadState('networkidle');
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale', { timeout: 15_000 });
    await offWith(page, 'Changes are paused until the connection is back.');
    await pick(page, 'Discard changes');
    await expect(changed(page)).toBeHidden();
    await expect(toolbar(page).search()).toHaveValue('');
    await lif.startServer();
  });

  /** The box has the keyboard: what is typed lands in it, over the selected name. */
  const typedInBox = async (page: Page, box: Locator) => {
    await expect(box).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.type('Weekly work e2');
    await expect(box).toHaveValue('Weekly work e2');
    await expect(box).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  for (const entry_ of ['Rename…', 'Save as new view…']) {
    test(`"${entry_}" takes the typed text also when the box opens again with a row focused`, async ({ page, lif, app }) => {
      writeViews(lif.lifPath, [DOING, TODO]);
      await app.goto('/items?f.status=in-progress&saved=doing');
      await (await toolbar(page).openSearch()).fill('Sv');
      const box = page.getByRole('textbox', { name: entry_ === 'Rename…' ? 'New name of “In progress”' : 'Name of the new view' });
      await pick(page, entry_);
      await expect(box).toBeFocused();
      await box.press('Escape');
      await expect(titleButton(page)).toBeFocused();
      const row = page.getByRole('grid', { name: 'Items' }).locator('[tabindex="0"]').first();
      await row.focus();
      await expect(row).toBeFocused();
      await pick(page, entry_);
      await typedInBox(page, box);
    });
  }

  test('"Rename…" takes the typed text right after a new view was saved, when the list has the focus', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save as new view…');
    await nameBox(page).fill('Mine');
    await nameBox(page).press('Enter');
    await expect(page.getByRole('grid', { name: 'Items' }).locator(':focus')).toHaveCount(1);
    await pick(page, 'Rename…');
    await typedInBox(page, page.getByRole('textbox', { name: 'New name of “Mine”' }));
  });

  for (const by of ['the pointer', 'the keys'] as const) {
    test(`after "Discard changes" by ${by} the focus is on the list`, async ({ page, lif, app }) => {
      writeViews(lif.lifPath, [DOING]);
      await app.goto('/items?f.status=in-progress&saved=doing');
      await (await toolbar(page).openSearch()).fill('Sv');
      await expect(changed(page)).toBeVisible();
      if (by === 'the pointer') await pick(page, 'Discard changes');
      else {
        await titleButton(page).focus();
        await page.keyboard.press('Enter');
        await expect(choice(page, 'Save')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await expect(choice(page, 'Discard changes')).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await expect(changed(page)).toBeHidden();
      await expect(page.getByRole('grid', { name: 'Items' }).locator(':focus')).toHaveCount(1);
    });
  }

  test('after "Discard changes" on the Board the focus is on a card', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [{ id: 'board', name: 'Board', query: 'view=board' }]);
    await app.goto('/items?view=board&q=Sv&saved=board');
    await expect(changed(page)).toBeVisible();
    await pick(page, 'Discard changes');
    await expect(changed(page)).toBeHidden();
    await expect(page.locator('[data-board] [data-board-target]:focus')).toHaveCount(1);
  });

  test('the title stays until the name box is there, and stays when its code does not arrive', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await page.route('**/assets/saved-view-name-box-*.js', (route) => route.fulfill({ status: 404 }));
    await app.goto('/items?f.status=in-progress&saved=doing');
    await titleButton(page).click();
    await expect(page.getByText('A part of the page could not be loaded.').first()).toBeVisible();
    await expect(title(page)).toHaveText('In progress');
    await expect(titleButton(page)).toBeVisible();
  });

  test('the menu code is there once the page was idle: the entries of an unchanged view say why, also with the server gone', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    // Not with the first load, a few seconds later.
    const pending = new Set<unknown>();
    page.on('request', (request) => request.url().endsWith('.js') && pending.add(request));
    page.on('requestfinished', (request) => pending.delete(request));
    const loaded = page.waitForRequest(/view-title-menu-items/);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await loaded;
    await expect.poll(() => pending.size).toBe(0);
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale', { timeout: 15_000 });
    await titleButton(page).click();
    for (const name of [/^Rename/, /home page/, /^Delete/]) await expect(page.getByRole('menuitem', { name })).toHaveAccessibleDescription('Changes are paused until the connection is back.');
    await lif.startServer();
  });

  test('a view renamed here but deleted elsewhere comes back open, is said, and the focus is on the title', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await pick(page, 'Rename…');
    const box = page.getByRole('textbox', { name: 'New name of “In progress”' });
    await expect(box).toBeFocused();
    writeViews(lif.lifPath, [TODO]);
    await refocus(page);
    await expect(message(page)).toContainText('“In progress” was deleted elsewhere.');
    await box.fill('Still here');
    await box.press('Enter');
    await expect(message(page)).toContainText('Saved “Still here”.');
    await expect(titleButton(page)).toHaveAccessibleName('Still here');
    await expect(titleButton(page)).toBeFocused();
    expect(stored(lif.lifPath)).toContain('Still here');
  });

  test('Rename from the title writes the typed name over one given elsewhere meanwhile, as the sidebar box does', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await pick(page, 'Rename…');
    const box = page.getByRole('textbox');
    await expect(box).toBeFocused();
    writeViews(lif.lifPath, [{ ...DOING, name: 'Theirs' }]);
    await refocus(page);
    await expect(page.getByRole('textbox', { name: 'New name of “Theirs”' })).toBeVisible();
    await box.press('Enter');
    await expect(titleButton(page)).toHaveAccessibleName('In progress');
    expect(stored(lif.lifPath)).not.toContain('Theirs');
  });

  test('a refused save shows in the danger colour, and Delete takes it away; Undo of that Delete leaves the focus on the title where no entry is drawn', async ({ page, lif, app }, testInfo) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    writeViews(lif.lifPath, [DOING, { ...TODO, name: 'Later' }]);
    await pick(page, 'Save');
    const conflict = page.getByRole('main').getByText('Save once more to keep your change.');
    await expect(conflict).toHaveClass(/text-status-danger/);
    await pick(page, 'Delete');
    await expect(message(page)).toContainText('Deleted “In progress”.');
    await expect(conflict).toHaveCount(0);
    if (testInfo.project.name !== 'phone') await page.getByRole('button', { name: 'Collapse navigation' }).click();
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(message(page)).toContainText('Restored “In progress”.');
    await expect(titleButton(page)).toBeFocused();
  });

  test('the menu renames with the name selected, sets the home page and deletes with Undo; the focus stays at the title', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await pick(page, 'Set as home page');
    await expect(message(page)).toContainText('The web UI now opens with “In progress”.');
    await expect(titleButton(page)).toBeFocused();
    await pick(page, 'Rename…');
    const box = page.getByRole('textbox', { name: 'New name of “In progress”' });
    await expect(box).toBeFocused();
    expect(await box.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!))).toBe('In progress');
    await box.press('Escape');
    await expect(titleButton(page)).toBeFocused();
    await pick(page, 'Rename…');
    await box.fill('Next up');
    await button(page, 'Save').click();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('A view named “Next up” exists. Choose another name.');
    await box.fill('Doing now');
    await box.press('Enter');
    await expect(titleButton(page)).toHaveAccessibleName('Doing now');
    await expect(titleButton(page)).toBeFocused();
    expect(stored(lif.lifPath)).toContain('Doing now');
    await pick(page, 'Delete');
    await expect(message(page)).toContainText('Deleted “Doing now”. The web UI now opens with Start.');
    await expect(titleButton(page)).toHaveAccessibleName('Items');
    await expect(titleButton(page)).toBeFocused();
    await message(page).getByRole('button', { name: 'Undo' }).click();
    await expect(titleButton(page)).toHaveAccessibleName('Doing now');
  });
});

test.describe('phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('the name keeps the line and the mark goes below it where there is no room: a short name does not break', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [{ ...DOING, name: 'WebUI-Parity' }]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    const name = titleButton(page).locator('[data-view-name]');
    const chevron = titleButton(page).locator('svg');
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await height(name)).toBeLessThan(40);
      const [text, mark, icon] = [(await name.boundingBox())!, (await changed(page).boundingBox())!, (await chevron.boundingBox())!];
      expect(Math.abs(icon.y + icon.height / 2 - (text.y + text.height / 2))).toBeLessThan(6);
      expect(mark.y >= text.y + text.height || mark.x >= icon.x + icon.width).toBe(true);
    }
  });

  test('a long name wraps beside "Views", which stays at the top right before "New item"; the label of the name box stands above it', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [{ ...DOING, name: 'Release blockers of the web UI line' }]);
    await app.goto('/items?f.status=in-progress&saved=doing');
    const opener = button(page, 'Views');
    await expect(title(page)).toHaveText('Release blockers of the web UI line');
    const name = (await title(page).boundingBox())!;
    const views = (await opener.boundingBox())!;
    expect(views.x).toBeGreaterThanOrEqual(name.x + name.width);
    expect(views.y).toBeLessThan(name.y + 8);
    const newItem = (await button(page, 'New item').boundingBox())!;
    expect(views.x + views.width).toBeGreaterThan(newItem.x - 24);
    expect(newItem.x + newItem.width).toBeGreaterThan(page.viewportSize()!.width - 24);
    await (await toolbar(page).openSearch()).fill('Sv');
    await pick(page, 'Save as new view…');
    const label = (await page.getByText('Name of the new view', { exact: true }).boundingBox())!;
    const typed = (await nameBox(page).boundingBox())!;
    expect(typed.y).toBeGreaterThanOrEqual(label.y + label.height);
    expect((await button(page, 'Save new view').boundingBox())!.y).toBeGreaterThanOrEqual(typed.y + typed.height);
  });

  test('the name and the button Views; the sheet lists Items first, opens a view and closes; the title has the saves', async ({ page, lif, app }) => {
    writeViews(lif.lifPath, [DOING, TODO], 'todo');
    await app.goto('/items');
    await expect(title(page)).toHaveText('Items');
    await expect(title(page)).toBeInViewport();
    const opener = button(page, 'Views');
    expect((await opener.boundingBox())!.x).toBeGreaterThan((await title(page).boundingBox())!.x);
    await opener.click();
    const sheet = page.getByRole('dialog', { name: 'Views' });
    await expect(sheet.locator('a span[title]')).toHaveText([/^Items$/, /^In progress(,|$)/, /^Next up(,|$)/]);
    await expect(sheet.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    expect(await height(sheet.getByRole('link', { name: 'In progress' }))).toBeGreaterThanOrEqual(44);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.click();
    await sheet.getByRole('link', { name: 'In progress' }).click();
    await expect(sheet).toBeHidden();
    await expect(title(page)).toHaveText('In progress');
    await expect(opener).toBeFocused();
    await (await toolbar(page).openSearch()).fill('Sv');
    await expect(changed(page)).toBeVisible();
    // The keyboard order is the order on screen: the title, then "Views".
    await titleButton(page).focus();
    await page.keyboard.press('Tab');
    await expect(opener).toBeFocused();
    await pick(page, 'Save');
    await expect(message(page)).toContainText('Saved “In progress”.');
  });
});
