import type { Page, Request, Route } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { test, expect } from './app';
import type { LifCLI } from './fixtures';
import { ItemToolbarPage, metaOf, type App } from './pages';

// The copy of unsaved form text (beans-3i8z): a page that hides keeps what an open form holds, and a reload brings it back. And
// the fields of a touch screen, which iOS zooms into under 16 px.

const RESTORED = 'Your unsaved text is back. Not saved.';
const editor = (app: App) => app.items.drawer().getByRole('textbox', { name: 'Description' });
const newForm = (app: App) => app.items.drawer().getByRole('form', { name: /^New (item|child)$/ });
const newTitle = (app: App) => newForm(app).getByRole('textbox', { name: 'Title' });
const notice = (page: Page) => page.getByRole('status').filter({ hasText: /^(Unsaved text in|“.+” (no longer exists|is archived))/ });
const stored = (page: Page) => page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith('lif.form:')));
/** The description on disk, without the front matter. */
const bodyOf = (lif: LifCLI, id: string) => async () => (await lif.graphql<{ item: { body: string } }>(`{ item(id: "${id}") { body } }`)).item.body;

/** A reload asks the browser's own question while a form holds changes: the person goes on. */
async function reload(page: Page) {
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
}

async function openForm(app: App, title: string, id: string) {
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle(title)).toBeVisible();
  await app.edit.pencil().click();
  await expect(app.edit.title()).toBeVisible();
}

async function typeBody(app: App, text: string) {
  await editor(app).click();
  await app.page.keyboard.press('ControlOrMeta+End');
  await app.page.keyboard.type(text);
}

test.describe('the edit form', () => {
  test('comes back after a reload with text, fields, tags, parent and links, and Save clears the copy', async ({ page, lif, app }) => {
    const parent = await lif.create('demo-release', { type: 'milestone' });
    const blocker = await lif.create('demo-blocker');
    const id = await lif.create('demo-login', { body: 'first line' });
    await openForm(app, 'demo-login', id);
    await app.edit.title().fill('demo-login renamed');
    await typeBody(app, ' and more');
    await app.edit.pick('Priority', 'high');
    await app.edit.addTag().click();
    await app.edit.tagField().fill('demo-tag');
    await page.keyboard.press('Enter');
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill('demo-release');
    await app.edit.option(/demo-release/).click();
    await app.edit.form().getByRole('button', { name: 'Add to Blocked by' }).click();
    await page.getByRole('combobox', { name: 'Add to Blocked by' }).fill('demo-blocker');
    await app.edit.option(/demo-blocker/).click();

    await reload(page);
    await expect(app.edit.title()).toHaveValue('demo-login renamed');
    await expect(editor(app)).toContainText('first line and more');
    await expect(app.edit.menuButton('Priority')).toHaveAccessibleName('Priority: high');
    await expect(app.edit.tagChip('demo-tag')).toBeVisible();
    await expect(app.edit.parentField()).toContainText('demo-release');
    await expect(app.edit.form()).toContainText('demo-blocker');
    await expect(app.edit.form().getByText(RESTORED)).toBeVisible();
    // The cursor stands behind the restored title: a key does not replace it.
    await expect(app.edit.title()).toBeFocused();
    expect(await app.edit.title().evaluate((box: HTMLInputElement) => [box.selectionStart, box.selectionEnd, box.value.length])).toEqual([18, 18, 18]);
    await expect(app.edit.banner()).toBeHidden();
    await expect(notice(page)).toHaveCount(0);

    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect.poll(metaOf(lif, id)).toContain('demo-tag');
    await expect.poll(metaOf(lif, id)).toContain(parent);
    await expect.poll(metaOf(lif, id)).toContain(blocker);
    await expect.poll(bodyOf(lif, id)).toContain('first line and more');
    expect(await stored(page)).toEqual([]);
    await page.reload();
    await expect(app.items.drawerTitle('demo-login renamed')).toBeVisible();
    await expect(app.edit.form()).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('is kept when the page hides, and Discard clears the copy', async ({ page, lif, app }) => {
    const id = await lif.create('demo-hide');
    await openForm(app, 'demo-hide', id);
    await app.edit.title().fill('demo-hide typed');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(await stored(page)).toHaveLength(1);
    // The form is open: its copy is no news.
    await expect(notice(page)).toHaveCount(0);
    await app.edit.cancel().click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect.poll(() => stored(page)).toEqual([]);
    await page.reload();
    await expect(app.items.drawerTitle('demo-hide')).toBeVisible();
    await expect(app.edit.form()).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });

  test('shows the conflict banner when the file changed meanwhile, and Keep mine writes the restored text', async ({ page, lif, app }) => {
    const id = await lif.create('demo-conflict', { body: 'as written' });
    await openForm(app, 'demo-conflict', id);
    await app.edit.title().fill('demo-conflict mine');
    await typeBody(app, ' by me');
    // The page is away while the file changes.
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('about:blank');
    lif.run(['update', id, '--title', 'demo-conflict theirs', '--body', 'rewritten on disk']);
    await lif.waitServed(id, 'demo-conflict theirs');
    await app.goto(`/items?item=${id}`);
    await expect(app.edit.banner()).toBeVisible();
    await expect(app.edit.title()).toHaveValue('demo-conflict mine');
    await expect(editor(app)).toContainText('as written by me');
    expect(await bodyOf(lif, id)()).toContain('rewritten on disk');
    await app.edit.bannerButton('Show differences').click();
    await expect(app.edit.differences().first()).toBeVisible();
    await app.edit.bannerButton('Keep mine').click();
    await expect.poll(bodyOf(lif, id)).toContain('as written by me');
    await expect.poll(metaOf(lif, id)).toContain('demo-conflict mine');
    await expect.poll(() => stored(page)).toEqual([]);
  });

  test('shows the conflict banner when only fields were typed and the file changed meanwhile', async ({ page, lif, app }) => {
    const id = await lif.create('demo-fields-conflict', { priority: 'normal' });
    await openForm(app, 'demo-fields-conflict', id);
    await app.edit.title().fill('demo-fields-conflict mine');
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('about:blank');
    lif.run(['update', id, '--title', 'demo-fields-conflict theirs']);
    await lif.waitServed(id, 'demo-fields-conflict theirs');
    await app.goto(`/items?item=${id}`);
    await expect(app.edit.banner()).toBeVisible();
    await expect(app.edit.title()).toHaveValue('demo-fields-conflict mine');
  });

  /** Picks "Create …" as the parent of the open form; the picker offers it once some item can hold this one. */
  async function newParent(app: App, title: string) {
    await app.edit.changeParent().click();
    await app.edit.parentInput().fill(title);
    await app.edit.option(new RegExp(`Create “${title}” as`)).click();
  }
  const titled = async (lif: LifCLI, title: string) => (await lif.graphql<{ items: { title: string }[] }>('{ items { title } }')).items.filter((item) => item.title === title).length;

  test('keeps a typed new parent, and Save creates it once', async ({ page, lif, app }) => {
    await lif.create('demo-holder', { type: 'epic' });
    const id = await lif.create('demo-child');
    await openForm(app, 'demo-child', id);
    await newParent(app, 'demo-newparent');
    await reload(page);
    await expect(app.edit.parentField()).toContainText('demo-newparent');
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    expect(await titled(lif, 'demo-newparent')).toBe(1);
  });

  test('reloaded while Save creates the parent, it says the parent may exist and creates no second one', async ({ page, lif, app }) => {
    await lif.create('demo-holder', { type: 'epic' });
    const id = await lif.create('demo-child');
    // The server creates the parent, the page never hears of it.
    let created = false;
    await page.route(/\/api\/graphql/, async (route) => {
      if (created || !(route.request().postData() ?? '').includes('mutation CreateItem')) return route.fallback();
      await route.fetch();
      created = true;
    });
    await openForm(app, 'demo-child', id);
    await newParent(app, 'demo-newparent');
    await app.edit.title().fill('demo-child typed');
    await app.edit.save().click();
    await expect.poll(() => created).toBe(true);
    await reload(page);
    await expect(app.edit.title()).toHaveValue('demo-child typed');
    await expect(app.edit.form()).toContainText('“demo-newparent” may exist already');
    await expect(app.edit.parentField()).not.toContainText('demo-newparent');
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    expect(await titled(lif, 'demo-newparent')).toBe(1);
  });

  test('of an archived item names it so, and offers Open and the text', async ({ page, lif, app, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await lif.create('demo-holder', { type: 'epic' });
    const id = await lif.create('demo-archived', { status: 'completed' });
    await openForm(app, 'demo-archived', id);
    await newParent(app, 'demo-typed-parent');
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('about:blank');
    await lif.graphql(`mutation { archiveItem(id: "${id}") }`);
    await expect.poll(async () => (await lif.graphql<{ item: { archived: boolean } }>(`{ item(id: "${id}") { archived } }`)).item.archived).toBe(true);
    await app.goto('/items');
    await expect(notice(page)).toContainText('“demo-archived” is archived. Its unsaved text is still here.');
    await notice(page).getByRole('button', { name: 'Copy text' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('demo-typed-parent');
    await notice(page).getByRole('button', { name: 'Open' }).click();
    await expect(app.items.drawerTitle('demo-archived')).toBeVisible();
  });

  test('of a gone item with no typed text offers no Copy text', async ({ page, lif, app }) => {
    const id = await lif.create('demo-priority');
    await openForm(app, 'demo-priority', id);
    await app.edit.pick('Priority', 'high');
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('about:blank');
    lif.run(['delete', id, '--force']);
    await lif.waitCount(0);
    await app.goto('/items');
    await expect(notice(page)).toContainText('“demo-priority” no longer exists. Its unsaved changes cannot be restored.');
    await expect(notice(page).getByRole('button', { name: 'Copy text' })).toHaveCount(0);
    await notice(page).getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.discardDialog().getByRole('button', { name: 'Keep changes' })).toBeVisible();
  });

  test('of another shape or version is ignored and removed', async ({ page, lif, app }) => {
    const id = await lif.create('demo-shape');
    await app.goto('/items');
    await page.evaluate((id) => {
      sessionStorage.setItem(`lif.form:1:/lif/:${id}`, '{"patch":null,"added":[]}');
      sessionStorage.setItem(`lif.form:/lif/:${id}`, '{"patch":{},"added":[]}');
    }, id);
    await openForm(app, 'demo-shape', id);
    await expect(app.edit.title()).toHaveValue('demo-shape');
    await expect(notice(page)).toHaveCount(0);
    expect(await stored(page)).toEqual([]);
  });

  test('comes back with the conflict of the description that stood before the reload, and Save stays off', async ({ page, lif, app }) => {
    const id = await lif.create('demo-banner', { body: 'as written' });
    await openForm(app, 'demo-banner', id);
    await typeBody(app, ' by me');
    lif.run(['update', id, '--body', 'rewritten on disk']);
    await expect(app.edit.banner()).toBeVisible();
    await reload(page);
    await expect(app.edit.banner()).toBeVisible();
    await expect(editor(app)).toContainText('as written by me');
    await expect(app.edit.save()).toBeDisabled();
    await page.keyboard.press('ControlOrMeta+s');
    expect(await bodyOf(lif, id)()).toContain('rewritten on disk');
  });

  test('of an item that is not open is told by the notice: Open brings the form, Discard asks first', async ({ page, lif, app }) => {
    const id = await lif.create('demo-elsewhere');
    await openForm(app, 'demo-elsewhere', id);
    await app.edit.title().fill('demo-elsewhere typed');
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await expect(notice(page)).toContainText('Unsaved text in “demo-elsewhere”.');
    await expect(app.items.drawer()).toHaveCount(0);

    await notice(page).getByRole('button', { name: 'Open' }).click();
    await expect(app.edit.title()).toHaveValue('demo-elsewhere typed');
    await expect(notice(page)).toHaveCount(0);

    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await notice(page).getByRole('button', { name: 'Discard' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Keep text' }).click();
    await expect(notice(page).getByRole('button', { name: 'Discard' })).toBeFocused();
    await notice(page).getByRole('button', { name: 'Discard' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(notice(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('main') !== null)).toBe(true);
    await page.reload();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    await expect(notice(page)).toHaveCount(0);
  });

  test('of an item that was deleted meanwhile offers its text to copy, and Discard', async ({ page, lif, app, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const id = await lif.create('demo-gone');
    await openForm(app, 'demo-gone', id);
    await typeBody(app, 'words worth keeping');
    page.once('dialog', (dialog) => void dialog.accept());
    await page.goto('about:blank');
    lif.run(['delete', id, '--force']);
    await lif.waitCount(0);
    await app.goto(`/items?item=${id}`);
    await expect(notice(page)).toContainText('“demo-gone” no longer exists. Its unsaved text is still here.');
    await notice(page).getByRole('button', { name: 'Copy text' }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('words worth keeping');
    await notice(page).getByRole('button', { name: 'Discard' }).click();
    await expect(app.edit.discardDialog()).toContainText('“demo-gone” no longer exists. Its unsaved changes go for good.');
    await expect(app.edit.discardDialog().getByRole('button', { name: 'Keep text' })).toBeVisible();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(notice(page)).toHaveCount(0);
    expect(await stored(page)).toEqual([]);
  });

  test('belongs to its tab', async ({ page, lif, app, context }) => {
    const id = await lif.create('demo-tabs');
    await openForm(app, 'demo-tabs', id);
    await app.edit.title().fill('demo-tabs typed');
    const other = await context.newPage();
    await other.goto(app.url('/items'));
    await expect(other.getByTestId('connection')).toHaveAttribute('data-state', 'live');
    await reload(page);
    await expect(app.edit.title()).toHaveValue('demo-tabs typed');
    await expect(notice(other)).toHaveCount(0);
    expect(await stored(other)).toEqual([]);
  });

  for (const [name, breakStorage] of [
    ['blocked', () => Object.defineProperty(window, 'sessionStorage', { get: () => { throw new DOMException('blocked', 'SecurityError'); } })],
    ['full', () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }]
  ] as const) {
    test(`works as before where storage is ${name}`, async ({ page, lif, app }) => {
      const errors: Error[] = [];
      page.on('pageerror', (error) => errors.push(error));
      await page.addInitScript(breakStorage);
      const id = await lif.create('demo-storage');
      await openForm(app, 'demo-storage', id);
      await app.edit.title().fill('demo-storage typed');
      await reload(page);
      await expect(app.items.drawerTitle('demo-storage')).toBeVisible();
      await app.edit.pencil().click();
      await app.edit.title().fill('demo-storage saved');
      await app.edit.save().click();
      await expect.poll(metaOf(lif, id)).toContain('demo-storage saved');
      expect(errors).toEqual([]);
    });
  }
});

test.describe('the form of a new item', () => {
  test('comes back after a reload, and Create clears the copy', async ({ page, lif, app }) => {
    const parent = await lif.create('demo-epic', { type: 'epic' });
    await app.goto(`/items?new=1&parent=${parent}`);
    await newTitle(app).fill('demo-new');
    await typeBody(app, 'typed on the phone');
    await reload(page);
    await expect(newTitle(app)).toHaveValue('demo-new');
    await expect(editor(app)).toContainText('typed on the phone');
    await expect(newForm(app).getByTestId('parent-field')).toContainText('demo-epic');
    await expect(newForm(app).getByText(RESTORED)).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    await newForm(app).getByRole('button', { name: 'Create' }).click();
    await expect(app.items.drawerTitle('demo-new')).toBeVisible();
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(notice(page)).toHaveCount(0);
  });

  test('without a title says that the text is back', async ({ page, lif, app }) => {
    await lif.create('demo-other');
    await app.goto('/items?new=1');
    await typeBody(app, 'only a description');
    await reload(page);
    await expect(editor(app)).toContainText('only a description');
    await expect(newForm(app).getByRole('status')).toContainText('Your unsaved text is back. Enter a title to create the item.');
  });

  test('is told by the notice from the list; Open brings it back with its parent, Cancel clears the copy', async ({ page, lif, app }) => {
    const parent = await lif.create('demo-epic', { type: 'epic' });
    await app.goto(`/items?new=1&parent=${parent}`);
    await newTitle(app).fill('demo-later');
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await expect(notice(page)).toContainText('Unsaved text in the new item “demo-later”.');
    await notice(page).getByRole('button', { name: 'Open' }).click();
    await expect(newTitle(app)).toHaveValue('demo-later');
    await expect(newForm(app).getByTestId('parent-field')).toContainText('demo-epic');
    await newForm(app).getByRole('button', { name: 'Cancel' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(notice(page)).toHaveCount(0);
  });
});

test.describe('the copies of new items', () => {
  const items = async (lif: LifCLI, title: string) => (await lif.graphql<{ items: { title: string }[] }>('{ items { title } }')).items.filter((item) => item.title === title).length;
  const isCreate = (body: string | null) => (body ?? '').includes('mutation CreateItem');

  /** Sends a create whose answer is lost; with `written` the server has created the item. */
  async function lostCreate(page: Page, app: App, written: boolean) {
    await page.route(/\/api\/graphql/, async (route) => {
      if (!isCreate(route.request().postData())) return route.fallback();
      if (written) await route.fetch();
      await route.abort();
    });
    await app.goto('/items?new=1');
    await newTitle(app).fill('demo-lost');
    await newForm(app).getByRole('button', { name: 'Create' }).click();
    await expect(newForm(app).getByRole('alert')).toContainText('No answer from the server.');
  }

  test('after a lost answer and a reload the warning stands and the item is offered, not created again', async ({ page, lif, app }) => {
    await lostCreate(page, app, true);
    await reload(page);
    await expect(newForm(app).getByRole('alert')).toContainText('with this title is in the list now.');
    await expect(newForm(app).getByRole('button', { name: 'Create again' })).toBeVisible();
    await newTitle(app).press('Enter');
    expect(await items(lif, 'demo-lost')).toBe(1);
  });

  test('after a lost answer and a reload an older item of the same title is not taken for the new one', async ({ page, lif, app }) => {
    await lif.create('demo-lost');
    await lostCreate(page, app, false);
    await reload(page);
    await expect(newForm(app).getByRole('alert')).toContainText('It is not in the list so far.');
  });

  test('stand one per parent, and the notice says that another one waits', async ({ page, lif, app }) => {
    const parent = await lif.create('demo-epic', { type: 'epic' });
    await app.goto('/items?new=1');
    await newTitle(app).fill('demo-first');
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto(`/items?new=1&parent=${parent}`);
    await expect(newTitle(app)).toHaveValue('');
    await newTitle(app).fill('demo-second');
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await expect(notice(page)).toContainText(/Unsaved text in the new item “demo-(first|second)”\. 1 more after this one\./);
    expect(await stored(page)).toHaveLength(2);
    // Open over another changed form asks first; what is discarded there does not come back.
    await notice(page).getByRole('button', { name: 'Open' }).click();
    const first = await newTitle(app).inputValue();
    const other = first === 'demo-first' ? 'demo-second' : 'demo-first';
    await expect(notice(page)).toContainText(`Unsaved text in the new item “${other}”.`);
    await notice(page).getByRole('button', { name: 'Open' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(newTitle(app)).toHaveValue(other);
    await expect(newForm(app).getByText(RESTORED)).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await expect(notice(page)).toContainText(`Unsaved text in the new item “${other}”.`);
    await expect(notice(page)).not.toContainText('more');
    expect(await stored(page)).toHaveLength(1);
  });
});

test.describe('the name of the project', () => {
  const asksName = (request: Request) => `${request.url()}${request.postData() ?? ''}`.includes('ProjectName');
  /** Answers the query for the name with `answer`, which may also abort or never come. */
  const onName = (page: Page, answer: (route: Route) => unknown) => page.route(/\/api\/graphql/, (route) => (asksName(route.request()) ? answer(route) : route.fallback()));

  test('failed once, the typed text is back after a reload', async ({ page, lif, app }) => {
    let asked = 0;
    await onName(page, (route) => (asked++ === 0 ? route.abort() : route.fallback()));
    const id = await lif.create('demo-offline');
    await openForm(app, 'demo-offline', id);
    await expect.poll(() => asked).toBe(1);
    await app.edit.title().fill('demo-offline typed');
    await reload(page);
    await expect(app.edit.title()).toHaveValue('demo-offline typed');
  });

  test('never answered, the new item form opens and its copy is written', async ({ page, app }) => {
    await onName(page, () => new Promise(() => {}));
    await app.goto('/items?new=1');
    await newTitle(app).fill('demo-waiting');
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));
    expect(await stored(page)).toHaveLength(1);
  });

  test('that differs from the one of the copy hides it, without removing it', async ({ page, lif, app }) => {
    let name = 'demo-one';
    await onName(page, (route) => route.fulfill({ json: { data: { projectName: name } } }));
    const id = await lif.create('demo-named');
    const named = page.waitForResponse((response) => asksName(response.request()));
    await openForm(app, 'demo-named', id);
    await named;
    await app.edit.title().fill('demo-named typed');
    name = 'demo-two';
    page.once('dialog', (dialog) => void dialog.accept());
    const other = page.waitForResponse((response) => asksName(response.request()));
    await app.goto('/items');
    await other;
    await expect(notice(page)).toHaveCount(0);
    expect(await stored(page)).toHaveLength(1);
    name = 'demo-one';
    await page.reload();
    await expect(notice(page)).toContainText('Unsaved text in “demo-named”.');
  });
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { ...SIZES.phone }, hasTouch: true });

  /** The fields on screen with a text under 16 px, by name. */
  const small = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('input:not([type="checkbox"], [type="radio"], [type="hidden"]), textarea, select, .cm-content, .cm-line')]
        .filter((field) => field.getClientRects().length > 0 && parseFloat(getComputedStyle(field).fontSize) < 16)
        .map((field) => field.getAttribute('aria-label') ?? field.outerHTML.slice(0, 80))
    );

  test('every field and the editor have at least 16 px, and the rows keep 44 px', async ({ page, lif, app }) => {
    const id = await lif.create('demo-fields', { body: 'text', tags: ['demo-tag'], extra: { owner: 'demo' } });
    await app.goto('/items');
    await (await new ItemToolbarPage(page).openSearch()).fill('demo');
    expect(await small(page)).toEqual([]);
    await openForm(app, 'demo-fields', id);
    await expect(editor(app)).toBeVisible();
    await app.edit.addTag().click();
    expect(await small(page)).toEqual([]);
    expect((await app.edit.title().boundingBox())!.height).toBe(44);
    await app.goto('/items?new=1');
    await expect(newTitle(app)).toBeVisible();
    await expect(editor(app)).toBeVisible();
    expect(await small(page)).toEqual([]);
  });
});

test('text in Complete and Scrap comes back after a reload, closing asks first, and a close or Discard drops the copy', async ({ page, lif, app }) => {
  const id = await lif.create('demo-close', { status: 'todo' });
  const complete = app.edit.closeDialog('Complete');
  const question = page.getByRole('dialog', { name: 'Discard changes?' });
  await app.goto(`/items?item=${id}`);
  await app.items.drawerMenu().click();
  await app.items.menuEntry('Complete').click();
  await complete.getByLabel('Summary').fill('half of a summary');
  await complete.getByLabel('Commit').fill('HEAD');
  await reload(page);
  await expect(complete.getByLabel('Summary')).toHaveValue('half of a summary');
  await expect(complete.getByLabel('Commit')).toHaveValue('HEAD');
  // As the edit form: it says so, and the caret stands behind the text that is back.
  // In the foot, where it shows with the keyboard up too.
  await expect(complete.locator('footer').getByRole('status')).toHaveText(RESTORED);
  await expect(complete.getByLabel('Summary')).toBeFocused();
  expect(await complete.getByLabel('Summary').evaluate((box: HTMLTextAreaElement) => [box.selectionStart, box.selectionEnd])).toEqual([17, 17]);

  await complete.getByRole('button', { name: 'Cancel' }).click();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(complete.getByLabel('Summary')).toHaveValue('half of a summary');
  // On a page without the items, the notice brings the dialog back.
  page.once('dialog', (dialog) => void dialog.accept());
  await app.goto('/trash');
  await notice(page).getByRole('button', { name: 'Open' }).click();
  await expect(complete.getByLabel('Summary')).toHaveValue('half of a summary');
  await page.keyboard.press('Escape');
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(complete).toHaveCount(0);
  expect(await stored(page)).toEqual([]);

  // From the menu of a row the address names no item: the dialog comes back all the same, and Scrap clears the copy.
  await app.goto('/items');
  await app.items.rowMenu('demo-close').click();
  await app.items.menuEntry('Scrap').click();
  const scrap = app.edit.closeDialog('Scrap');
  await scrap.getByLabel('Reason').fill('not needed');
  await reload(page);
  await expect(scrap.getByLabel('Reason')).toHaveValue('not needed');
  await expect(scrap.getByLabel('Reason')).toBeFocused();
  await expect(scrap.getByText(RESTORED)).toBeVisible();
  expect(await stored(page)).toHaveLength(1);
  await scrap.getByRole('button', { name: 'Scrap', exact: true }).click();
  await expect(scrap).toHaveCount(0);
  await expect.poll(() => stored(page)).toEqual([]);
  expect(lif.run(['show', id])).toContain('## Reason for Scrapping\n\nnot needed');
});

test('a sheet whose code does not load does not hold back the dialog that stood over it', async ({ page, lif, app }) => {
  const id = await lif.create('demo-stuck', { status: 'todo' });
  await app.goto(`/items?item=${id}`);
  await app.items.drawerMenu().click();
  await app.items.menuEntry('Complete').click();
  await app.edit.closeDialog('Complete').getByLabel('Summary').fill('still here');
  await page.route((url) => url.pathname.includes('/assets/item-details-'), (route) => route.abort('connectionrefused'));
  await reload(page);
  await expect(app.edit.closeDialog('Complete').getByLabel('Summary')).toHaveValue('still here');
});

test('"Open" on a notice stores the text of the dialog it replaces', async ({ page, lif, app }) => {
  const first = await lif.create('demo-first', { status: 'todo' });
  await lif.create('demo-second', { status: 'todo' });
  await app.goto('/items');
  // With the rows there the page has done its one look for what is to open again.
  await expect(app.items.domRow('demo-second')).toBeVisible();
  // A copy that waits, beside the dialog that is about to open.
  await page.evaluate((id) => {
    const copy = { title: 'demo-first', baseEtag: 'old', summary: '', commit: '', reason: 'kept before', page: performance.timeOrigin };
    sessionStorage.setItem(`lif.form:1:${new URL(document.baseURI).pathname}:scrap:${id}`, JSON.stringify(copy));
  }, first);
  await app.items.rowMenu('demo-second').click();
  await app.items.menuEntry('Scrap').click();
  const scrap = app.edit.closeDialog('Scrap');
  await scrap.getByLabel('Reason').fill('typed here');
  // The dialog hides the page from assistive technology; the notice still takes a press.
  const waiting = page.getByRole('status', { includeHidden: true }).filter({ hasText: 'Unsaved text in' });
  const open = waiting.getByRole('button', { name: 'Open', includeHidden: true });
  await open.click();
  await expect(scrap.getByLabel('Reason')).toHaveValue('kept before');
  await expect(waiting).toContainText('Unsaved text in “demo-second”.');
  await open.click();
  await expect(scrap.getByLabel('Reason')).toHaveValue('typed here');
});
