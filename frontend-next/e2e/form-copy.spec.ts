import type { Page } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { test, expect } from './app';
import type { LifCLI } from './fixtures';
import { ItemToolbarPage, metaOf, type App } from './pages';

// The copy of unsaved form text (beans-3i8z): a page that hides keeps what an open form holds, and a reload brings it back. And
// the fields of a touch screen, which iOS zooms into under 16 px.

const RESTORED = 'Your unsaved text is back.';
const editor = (app: App) => app.items.drawer().getByRole('textbox', { name: 'Description' });
const newForm = (app: App) => app.items.drawer().getByRole('form', { name: /^New (item|child)$/ });
const newTitle = (app: App) => newForm(app).getByRole('textbox', { name: 'Title' });
const notice = (page: Page) => page.getByRole('status').filter({ hasText: /^(Unsaved text in|“.+” no longer exists)/ });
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
    await expect(page.getByText(RESTORED)).toBeVisible();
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
    await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
    await expect(notice(page)).toBeVisible();
    await notice(page).getByRole('button', { name: 'Discard' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect(notice(page)).toHaveCount(0);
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
    await expect(page.getByText(RESTORED)).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
    await newForm(app).getByRole('button', { name: 'Create' }).click();
    await expect(app.items.drawerTitle('demo-new')).toBeVisible();
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(notice(page)).toHaveCount(0);
  });

  test('is told by the notice from the list; Open brings it back with its parent, Cancel clears the copy', async ({ page, lif, app }) => {
    const parent = await lif.create('demo-epic', { type: 'epic' });
    await app.goto(`/items?new=1&parent=${parent}`);
    await newTitle(app).fill('demo-later');
    page.once('dialog', (dialog) => void dialog.accept());
    await app.goto('/items');
    await expect(notice(page)).toContainText('Unsaved text in a new item.');
    await notice(page).getByRole('button', { name: 'Open' }).click();
    await expect(newTitle(app)).toHaveValue('demo-later');
    await expect(newForm(app).getByTestId('parent-field')).toContainText('demo-epic');
    await newForm(app).getByRole('button', { name: 'Cancel' }).click();
    await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
    await expect.poll(() => stored(page)).toEqual([]);
    await expect(notice(page)).toHaveCount(0);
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
