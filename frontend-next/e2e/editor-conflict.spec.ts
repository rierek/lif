import type { Page, Request } from '@playwright/test';
import { answerWrites, holdFeed, type App } from './pages';
import { test, expect } from './app';

// The description under live changes, ported from the SP3 editor spike (beans-c9ij) to the edit form: the typed text never changes by
// itself, a change on disk shows one banner, Keep mine writes over what the person changed only, and a deleted item keeps the text.

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];
type Server = { body: string; etag: string };
type Content = { cmTile: { view?: View; root: { view: View } } };
type View = { state: { doc: { toString(): string } } };

const SEED = 'Seed body';
const editor = (app: App) => app.edit.form().locator('.cm-content');

const editorText = (app: App) =>
  editor(app).evaluate((element) => {
    const { cmTile } = element as unknown as Content;
    return (cmTile.view ?? cmTile.root.view).state.doc.toString();
  });

async function serverItem(lif: Lif, id: string): Promise<Server | null> {
  return (await lif.graphql<{ item: Server | null }>(`{ item(id: "${id}") { body etag } }`))?.item ?? null;
}

/** `lif update` beside the page; returns the version once the server serves it. */
async function writeOutside(lif: Lif, id: string, text: string, args: string[] = []): Promise<Server> {
  const before = (await serverItem(lif, id))!.etag;
  lif.run(['update', id, '--body-append', text, ...args]);
  let now: Server | null = null;
  await expect.poll(async () => (now = await serverItem(lif, id))?.etag).not.toBe(before);
  return now!;
}

async function openForm(lif: Lif, app: App, title: string, body = SEED) {
  const id = await lif.create(title, { body });
  await app.goto(`/items?item=${id}`);
  await app.edit.pencil().click();
  await expect(editor(app)).toContainText(body.split('\n')[0]!);
  return id;
}

async function typeAtEnd(page: Page, app: App, text: string, delay?: number) {
  await editor(app).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(text, { delay });
}

test('an untouched text takes the new text from disk, without a banner', async ({ lif, app }) => {
  const id = await openForm(lif, app, 'Clean');
  const now = await writeOutside(lif, id, 'from outside');
  await expect.poll(() => editorText(app)).toBe(now.body);
  await expect(app.edit.banner()).toHaveCount(0);
});

test('a typed text stays byte for byte, one banner offers three ways and Save is off', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Dirty', 'line one\nline two');
  const scripts: string[] = [];
  page.on('request', (request) => scripts.push(request.url()));
  await typeAtEnd(page, app, ' mine');
  const draft = await editorText(app);
  await writeOutside(lif, id, 'line three');
  await expect(app.edit.banner()).toHaveCount(1);
  for (const name of ['Reload', 'Show differences', 'Keep mine'] as const) await expect(app.edit.bannerButton(name)).toBeEnabled();
  await expect(app.edit.save()).toBeDisabled();
  await expect(app.edit.title()).toHaveAttribute('aria-disabled', 'true');
  await page.waitForTimeout(500);
  expect(await editorText(app)).toBe(draft);
  expect(scripts.some((url) => /difference-list/.test(url))).toBe(false);
  await app.edit.bannerButton('Show differences').click();
  const difference = app.edit.differences();
  await expect(difference).toHaveCount(1);
  await expect(difference).toContainText('Description');
  await expect(difference).toContainText('line two mine');
  await expect(difference).toContainText('line three');
  // The text stays writable under the banner.
  await typeAtEnd(page, app, ' more');
  expect(await editorText(app)).toBe(`${draft} more`);
});

test('200 typed characters survive a change on disk in the middle of the typing', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Typing');
  const typed = Array.from({ length: 200 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
  const typing = typeAtEnd(page, app, typed, 10);
  await expect.poll(async () => (await editorText(app)).length).toBeGreaterThanOrEqual(SEED.length + 100);
  lif.run(['update', id, '--body-append', 'from outside']);
  await typing;
  await expect(app.edit.banner()).toBeVisible();
  expect(await editorText(app)).toBe(SEED + typed);
});

test('Keep mine writes the text over the newest version and leaves the unchanged title to the disk', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Keep');
  await typeAtEnd(page, app, ' my draft');
  const now = await writeOutside(lif, id, 'from outside', ['--title', 'Renamed outside']);
  await expect(app.edit.banner()).toBeVisible();
  const sent: Request[] = [];
  page.on('request', (request) => request.postData()?.includes('mutation UpdateItem(') && sent.push(request));
  await app.edit.bannerButton('Keep mine').click();
  await expect(app.edit.form()).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.postDataJSON().variables).toEqual({ id, input: { body: `${SEED} my draft`, ifMatch: now.etag } });
  await expect.poll(async () => (await serverItem(lif, id))?.body).toBe(`${SEED} my draft`);
  await expect(app.items.drawerTitle('Renamed outside')).toBeVisible();
});

test('Reload asks before it drops a typed text, and then shows the text on disk', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Reload');
  await typeAtEnd(page, app, ' my draft');
  await writeOutside(lif, id, 'from outside');
  await app.edit.bannerButton('Reload').click();
  await expect(app.edit.discardDialog()).toBeVisible();
  await app.edit.discardDialog().getByRole('button', { name: 'Keep editing' }).click();
  expect(await editorText(app)).toBe(`${SEED} my draft`);
  await app.edit.bannerButton('Reload').click();
  await app.edit.discardDialog().getByRole('button', { name: 'Discard' }).click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect(app.items.drawer()).toContainText('from outside');
  await app.edit.pencil().click();
  await expect.poll(() => editorText(app)).toContain('from outside');
  await expect(app.edit.banner()).toHaveCount(0);
});

test('a save that meets a newer version shows the banner; the held change arrives, and Keep mine writes', async ({ page, lif, app }) => {
  const feed = await holdFeed(page);
  const id = await openForm(lif, app, 'Held');
  feed.hold();
  const now = await writeOutside(lif, id, 'from outside');
  await typeAtEnd(page, app, ' my draft');
  await expect(app.edit.banner()).toHaveCount(0); // the change is held back
  await app.edit.save().click();
  await expect(app.edit.banner()).toBeVisible();
  expect(await editorText(app)).toBe(`${SEED} my draft`);
  expect((await serverItem(lif, id))!.body).toBe(now.body);
  feed.release();
  await feed.caughtUp(lif, id);
  await expect(app.edit.bannerButton('Keep mine')).toBeEnabled();
  await app.edit.bannerButton('Show differences').click();
  await expect(app.edit.differences()).toContainText('from outside');
  expect(await editorText(app)).toBe(`${SEED} my draft`);
  await app.edit.bannerButton('Keep mine').click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(async () => (await serverItem(lif, id))?.body).toBe(`${SEED} my draft`);
});

test('a second tab that saves first leaves the typed text of this one, with the banner', async ({ page, lif, app, context }) => {
  const id = await openForm(lif, app, 'Two tabs');
  await typeAtEnd(page, app, ' from the first');
  const other = await context.newPage();
  await other.goto(page.url().replace(/[?#].*$/, `?item=${id}`));
  await other.getByRole('button', { name: 'Edit item', exact: true }).click();
  await other.locator('.cm-content').click();
  await other.keyboard.press('ControlOrMeta+End');
  await other.keyboard.type(' from the second');
  await other.getByRole('form', { name: 'Edit item' }).getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await serverItem(lif, id))?.body).toBe(`${SEED} from the second`);
  await page.bringToFront();
  await expect(app.edit.banner()).toBeVisible();
  expect(await editorText(app)).toBe(`${SEED} from the first`);
});

test('a resize over the phone breakpoint keeps the typed text', async ({ page, lif, app }) => {
  await openForm(lif, app, 'Resize');
  await typeAtEnd(page, app, ' kept');
  const before = page.viewportSize()!;
  await page.setViewportSize(before.width < 768 ? { width: 1200, height: 800 } : { width: 390, height: 800 });
  await expect(editor(app)).toBeVisible();
  await expect.poll(() => editorText(app)).toBe(`${SEED} kept`);
  await page.setViewportSize(before);
  await expect.poll(() => editorText(app)).toBe(`${SEED} kept`);
});

test('a deleted item keeps the typed text to copy, Save off; when it comes back the form goes on', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Deleted');
  await typeAtEnd(page, app, ' my draft');
  lif.run(['delete', '-f', id]);
  const gone = page.getByTestId('gone-banner');
  await expect(gone).toContainText('This item left the list (deleted or archived on disk). Your changes were not saved.');
  await expect(gone.getByRole('button', { name: 'Copy the description' })).toBeVisible();
  await expect(app.edit.save()).toBeDisabled();
  await expect(app.edit.title()).toHaveAttribute('aria-disabled', 'true');
  expect(await editorText(app)).toBe(`${SEED} my draft`);
  // `force`: the box says it is off, and the text in it must still be there to select.
  await editor(app).locator('.cm-line').first().click({ clickCount: 3, force: true });
  expect(await page.evaluate(() => window.getSelection()?.toString())).toContain(`${SEED} my draft`);
  lif.run(['trash', 'restore', id]);
  await expect(gone).toHaveCount(0);
  await expect(app.edit.save()).toBeEnabled();
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(async () => (await serverItem(lif, id))?.body).toBe(`${SEED} my draft`);
});

test('while the item of a form in conflict is gone, only that shows; the conflict returns with the item', async ({ page, lif, app }) => {
  const id = await openForm(lif, app, 'Gone in conflict');
  await typeAtEnd(page, app, ' my draft');
  await writeOutside(lif, id, 'from outside');
  await expect(app.edit.banner()).toContainText('Reload drops your changes and shows the version on disk.');
  await app.edit.banner().getByRole('button', { name: 'Show differences' }).click();
  await expect(app.edit.banner()).toContainText('− On disk + Yours');
  lif.run(['delete', '-f', id]);
  await expect(page.getByTestId('gone-banner')).toBeVisible();
  await expect(app.edit.banner()).toHaveCount(0);
  await expect(app.edit.form().getByRole('alert')).toHaveCount(1);
  lif.run(['trash', 'restore', id]);
  await expect(app.edit.banner()).toBeVisible();
  await expect(page.getByTestId('gone-banner')).toHaveCount(0);
});

test('a form without changes closes when its item is deleted', async ({ lif, app }) => {
  const id = await openForm(lif, app, 'Deleted clean');
  lif.run(['delete', '-f', id]);
  await expect(app.edit.form()).toHaveCount(0);
});

test('a drag over the text selects it and leaves the drawer open', async ({ page, lif, app }) => {
  await openForm(lif, app, 'Drag');
  const line = editor(app).locator('.cm-line').first();
  // In one column the description comes after the fields, below the fold.
  await line.scrollIntoViewIfNeeded();
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 10 });
  await page.mouse.move(box.x + 300, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect(app.items.drawer()).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toContain(SEED);
});

/** Holds every write until `release`. */
async function holdWrites(page: Page) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await answerWrites(page, 'UpdateItem', async (route) => {
    await held;
    await route.fallback();
  });
  return () => release();
}

for (const foreign of [false, true]) {
  const name = foreign ? 'a change from outside beside an own status pick still shows the banner' : 'an own status pick under a typed text is no change on disk';
  test(name, async ({ page, lif, app }) => {
    const id = await openForm(lif, app, 'Own pick');
    const release = await holdWrites(page);
    await app.edit.pick('Status', 'in-progress');
    await typeAtEnd(page, app, ' my draft');
    release();
    await expect.poll(async () => lif.run(['show', id, '--meta'])).toContain('status: in-progress');
    if (foreign) await writeOutside(lif, id, 'from outside');
    else await expect(app.edit.save()).toBeEnabled();
    await expect(app.edit.banner()).toHaveCount(foreign ? 1 : 0);
    if (foreign) return;
    await app.edit.save().click();
    await expect(app.edit.form()).toHaveCount(0);
    await expect.poll(async () => (await serverItem(lif, id))?.body).toBe(`${SEED} my draft`);
  });
}

test('a title saved just before the form opens again is no change on disk', async ({ page, lif, app }) => {
  await openForm(lif, app, 'Own title');
  await app.edit.title().fill('Own title, renamed');
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await app.edit.pencil().click();
  await typeAtEnd(page, app, ' my draft');
  await expect(app.edit.save()).toBeEnabled();
  await expect(app.edit.banner()).toHaveCount(0);
});
