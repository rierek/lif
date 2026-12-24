import type { Page } from '@playwright/test';
import { answerWrites, type App } from './pages';
import { test, expect } from './app';

// The description in the edit form (D122 of beans-rx6c): the editor loads with the form, one Save writes it with the fields, the text
// never changes by itself and the remote media gate of the read view holds. Conflicts are in editor-conflict.spec.ts.

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];

const EDITOR_CHUNK = /\/description-editor-[^/]*\.js$/;
const editor = (app: App) => app.edit.form().locator('.cm-content');
const box = (app: App) => app.edit.form().getByRole('textbox', { name: 'Description' });

type View = { state: { doc: { toString(): string } } };
type Content = { cmTile: { view?: View; root: { view: View } } };

/** The text of the editor as its document holds it, not as the lines on screen draw it. */
const editorText = (app: App) =>
  editor(app).evaluate((element) => {
    const { cmTile } = element as unknown as Content;
    return (cmTile.view ?? cmTile.root.view).state.doc.toString();
  });

const bodyOf = (lif: Lif, id: string) => async () => (await lif.graphql<{ item: { body: string } | null }>(`{ item(id: "${id}") { body } }`))?.item?.body;

/** The variables of the writes the page sends. */
function writesOf(page: Page) {
  const sent: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.postData()?.includes('mutation UpdateItem(')) sent.push(request.postDataJSON().variables.input);
  });
  return sent;
}

async function openItem(lif: Lif, app: App, title: string, opts: Parameters<Lif['create']>[1] = {}) {
  const id = await lif.create(title, opts);
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle(title)).toBeVisible();
  await expect(app.edit.menuButton('Status')).not.toHaveAttribute('aria-disabled', 'true');
  return id;
}

async function openForm(app: App) {
  await app.edit.pencil().click();
  await expect(editor(app)).toBeVisible();
}

/** Puts the caret at the end of the text and types. */
async function typeAtEnd(page: Page, app: App, text: string) {
  await editor(app).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(text);
}

test('the editor loads with the form, not before, and the read view has no edit button at the description', async ({ page, lif, app }) => {
  const scripts: string[] = [];
  page.on('request', (request) => request.url().endsWith('.js') && scripts.push(request.url()));
  const id = await openItem(lif, app, 'Loads later', { body: '- [x] one\n- [ ] two' });
  await page.waitForLoadState('networkidle');
  expect(scripts.filter((url) => EDITOR_CHUNK.test(url))).toEqual([]);
  await expect(page.getByRole('button', { name: /edit (body|description)/i })).toHaveCount(0);
  const before = scripts.length;
  await openForm(app);
  expect(scripts.filter((url) => EDITOR_CHUNK.test(url))).toHaveLength(1);
  // The toolbar scrolls by itself: the sheet never does sideways, also on a phone.
  const overflow = await app.edit.form().evaluate((form) => {
    let box = form.parentElement!;
    while (!/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement!;
    return box.scrollWidth - box.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
  console.log('scripts of the form:', scripts.slice(before).map((url) => url.split('/').pop()).join(' '));
  await expect(app.edit.form()).toContainText('Markdown · 2 tasks, 1 done');
  await expect(app.edit.form().getByRole('button', { name: /^(Save|Cancel)$/ })).toHaveCount(2);
  const sent = writesOf(page);
  // Enter in a task list starts the next task.
  await typeAtEnd(page, app, '\nthree');
  await expect(app.edit.form()).toContainText('Markdown · 3 tasks, 1 done');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one\n- [ ] two\n- [ ] three');
  expect(sent).toHaveLength(1);
});

test('a text that was not changed is not sent; CRLF, the trailing line and the extra keys stay', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Bytes', { body: 'line one\r\nline two\n', extra: { custom: 'kept' } });
  const stored = (await bodyOf(lif, id)())!;
  expect(stored).toContain('\r\n');
  const sent = writesOf(page);
  await openForm(app);
  await app.edit.title().fill('Bytes, renamed');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).not.toHaveProperty('body');
  expect(await bodyOf(lif, id)()).toBe(stored);

  // Typed and taken back: nothing to save.
  await openForm(app);
  await typeAtEnd(page, app, 'x');
  await page.keyboard.press('Backspace');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  expect(sent).toHaveLength(1);

  await openForm(app);
  await editor(app).click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.press('End');
  await page.keyboard.type(' more');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]!.body).toBe(stored.replace('line one', 'line one more'));
  await expect.poll(bodyOf(lif, id)).toBe(stored.replace('line one', 'line one more'));
  expect(lif.run(['show', id])).toContain('custom: kept');
});

test('a text of 200 KB can be edited and saved', async ({ page, lif, app }) => {
  const body = Array.from({ length: 4000 }, (_, i) => `Line ${i} of a long description, with **bold** text.`).join('\n');
  expect(body.length).toBeGreaterThan(200_000);
  const [id] = lif.writeItems(1, 0, body);
  await lif.waitServed(id!, 'Item 0');
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle('Item 0')).toBeVisible();
  await openForm(app);
  const started = Date.now();
  await typeAtEnd(page, app, ' the end');
  await expect(editor(app)).toContainText('the end');
  console.log('200 KB, typing at the end took ms:', Date.now() - started);
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(async () => (await bodyOf(lif, id!)())?.endsWith('text. the end')).toBe(true);
});

test('[[ lists other items, not this one, and a pick writes the id', async ({ page, lif, app }) => {
  const other = await lif.create('Findable neighbour', { status: 'draft' });
  await openItem(lif, app, 'Findable self', { body: 'See ' });
  await openForm(app);
  await typeAtEnd(page, app, '[[Findable');
  const list = page.getByRole('listbox', { name: /Item links|Completions/ });
  await expect(list.getByRole('option')).toHaveCount(1);
  await expect(list.getByRole('option')).toContainText('Findable neighbour');
  await expect(list.getByRole('option')).toContainText(`${other} · draft`);
  await list.getByRole('option').click();
  expect(await editorText(app)).toContain(other);
});

test('Escape in the description closes neither the list, the form nor the drawer', async ({ page, lif, app }) => {
  await lif.create('Something to list');
  await openItem(lif, app, 'Escape', { body: 'Text' });
  await openForm(app);
  await typeAtEnd(page, app, ' more [[');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(app.edit.form()).toBeVisible();
  await expect(app.edit.discardDialog()).toHaveCount(0);
});

test('an editor that does not load leaves a plain text area that saves', async ({ page, lif, app }) => {
  await page.route(EDITOR_CHUNK, (route) => route.abort());
  const id = await openItem(lif, app, 'No editor', { body: 'Plain' });
  await app.edit.pencil().click();
  await expect(app.edit.form()).toContainText('The editor could not be loaded. This is the plain text.');
  await expect(box(app)).toHaveValue('Plain');
  await box(app).fill('Plain, edited');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(bodyOf(lif, id)).toBe('Plain, edited');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('typing while the editor is on its way is kept, and the editor takes over once the box is left', async ({ page, lif, app }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(EDITOR_CHUNK, async (route) => {
    await held;
    await route.fallback();
  });
  await openItem(lif, app, 'Slow editor', { body: 'Start' });
  await app.edit.pencil().click();
  await expect(app.edit.form()).toContainText('Loading the editor');
  await box(app).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('End');
  await page.keyboard.type(' typed early');
  release();
  await page.waitForLoadState('networkidle');
  await expect(box(app)).toHaveValue('Start typed early');
  await app.edit.title().click();
  await expect(editor(app)).toBeVisible();
  expect(await editorText(app)).toBe('Start typed early');
});

test('a text that does not load says why, and the other fields still save without a body', async ({ page, lif, app }) => {
  let broken = true;
  // Queries go as GET, so the operation is in the address or in the body.
  await page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    (route) =>
      broken && `${new URL(route.request().url()).searchParams.get('query')}${route.request().postData()}`.includes('query ItemBody')
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, errors: [{ message: 'boom' }] }) })
        : route.fallback()
  );
  const id = await lif.create('No text', { body: 'Untouched' });
  const sent = writesOf(page);
  await app.goto(`/items?item=${id}`);
  await app.edit.pencil().click();
  await expect(app.edit.form()).toContainText('The description could not be loaded');
  await app.edit.title().fill('No text, renamed');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]).not.toHaveProperty('body');

  await app.edit.pencil().click();
  broken = false;
  await app.edit.form().getByRole('button', { name: 'Try again' }).click();
  await expect(editor(app)).toBeVisible();
  expect(await editorText(app)).toBe('Untouched');
});

for (const status of [401, 403]) {
  test(`a save answered ${status} keeps the typed text, and the next save writes all`, async ({ page, lif, app }) => {
    const id = await openItem(lif, app, `Refused ${status}`, { body: 'Before' });
    let refuse = true;
    await answerWrites(page, 'UpdateItem', (route) => (refuse ? route.fulfill({ status, body: 'no' }) : route.fallback()));
    await openForm(app);
    await app.edit.title().fill(`Refused ${status}, renamed`);
    await typeAtEnd(page, app, ' and after');
    await app.edit.save().click();
    await expect(app.edit.form()).toContainText('The server refuses changes. Save tries again.');
    await expect(app.edit.save()).toBeEnabled();
    expect(await editorText(app)).toBe('Before and after');
    refuse = false;
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect.poll(bodyOf(lif, id)).toBe('Before and after');
  });
}

test('while the server is away the text stays writable and keeps the focus, and saves after the reconnect', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Away', { body: 'Home' });
  await openForm(app);
  await typeAtEnd(page, app, ' one');
  await lif.stopServer();
  await expect(app.edit.save()).toBeDisabled({ timeout: 15_000 });
  await page.keyboard.type(' two');
  await expect(editor(app)).toBeFocused();
  expect(await editorText(app)).toBe('Home one two');
  await lif.startServer();
  await expect(app.edit.save()).toBeEnabled({ timeout: 20_000 });
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(bodyOf(lif, id)).toBe('Home one two');
});

test('a remote image waits for its button, in the editor as in the read view', async ({ page, lif, app }) => {
  const asked: string[] = [];
  await page.route('https://images.example/**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' });
  });
  await openItem(lif, app, 'Remote', { body: 'A picture:\n\n![shot](https://images.example/shot.svg)\n\nEnd' });
  await openForm(app);
  await expect(app.edit.form().getByRole('button', { name: 'Load image from images.example' })).toBeVisible();
  expect(asked).toEqual([]);
  await app.edit.form().getByRole('button', { name: 'Load image from images.example' }).click();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
});
