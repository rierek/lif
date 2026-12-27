import type { Locator, Page } from '@playwright/test';
import { SIZES } from '../src/lib/breakpoints';
import { answerWrites, type App } from './pages';
import { test, expect } from './app';
import { onScreenKeyboard } from './keyboard';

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

/** Whether the middle of the element is the element: nothing lies over it and no box cuts it off. */
async function inSight(at: Locator) {
  // The box as Playwright measures it, not as the page does: `onScreenKeyboard` may shift what the page reads.
  const { x, y, width, height } = (await at.boundingBox())!;
  return at.evaluate((el, [left, top]) => el.contains(document.elementFromPoint(left, top)), [x + width / 2, y + height / 2] as const);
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
  // The toolbar scrolls by itself: the box of the fields never does sideways, also on a phone.
  const overflow = await app.edit.form().evaluate((form) => form.firstElementChild!.scrollWidth - form.firstElementChild!.clientWidth);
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

// The foot lies over nothing: the box the fields scroll in ends above it, so the editor keeps its caret in sight.
for (const size of [
  { width: 390, height: 844 },
  { width: 390, height: 544 },
  { width: 1024, height: 768 }
]) {
  test(`typed text never lies under the foot at ${size.width}x${size.height}`, async ({ page, lif, app }) => {
    await page.setViewportSize(size);
    await openItem(lif, app, 'Typed near the foot');
    await openForm(app);
    await editor(app).click();
    const foot = app.edit.form().locator(':scope > div').last();
    for (let line = 0; line < 30; line++) {
      await page.keyboard.type(`Line ${line}`);
      await expect
        .poll(async () => {
          const caret = await editor(app).evaluate((element) => {
            const { cmTile } = element as unknown as Content;
            const view = (cmTile.view ?? cmTile.root.view) as unknown as { state: { selection: { main: { head: number } } }; coordsAtPos(at: number): { bottom: number } | null };
            return view.coordsAtPos(view.state.selection.main.head)?.bottom ?? Infinity;
          });
          return caret - (await foot.boundingBox())!.y;
        })
        .toBeLessThanOrEqual(0);
      await page.keyboard.press('Enter');
    }
  });
}

test('Escape, then Tab leaves the text past its task boxes', async ({ page, lif, app }) => {
  await openItem(lif, app, 'Boxes', { body: '- [x] one\n- [ ] two\n\nafter' });
  await openForm(app);
  await typeAtEnd(page, app, '');
  await expect(app.edit.form().locator('.cm-content input[type=checkbox]')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(app.edit.cancel()).toBeFocused();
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

test('"Copy code" covers neither code nor the line above, and a code block is no higher for it', async ({ page, lif, app }) => {
  const fence = (code: string, lead = '') => ['```', code, '```'].map((line) => lead + line).join('\n');
  // Lines that reach under the button from the left.
  const long = 'a long line of words that reaches the far side '.repeat(3);
  const body = [fence(`first ${long}`), '## A heading', fence(`below a heading ${long}`), long, fence(`below a paragraph ${long}`), `- ${long}\n\n${fence(`in a list ${long}`, '  ')}`, `> ${long}\n>\n${fence(`in a quote ${long}`, '> ')}`].join('\n\n');
  await openItem(lif, app, 'Holds code', { body });
  const buttons = app.items.drawer().getByRole('button', { name: 'Copy code' });
  await expect(buttons).toHaveCount(5);
  // The first block of the description has its margin inside the box: the button above it is not cut off.
  expect(await buttons.first().evaluate((button) => { const at = button.getBoundingClientRect(); return document.elementFromPoint(at.x + at.width / 2, at.y + 2) === button; })).toBe(true);
  const found = await buttons.evaluateAll((all) =>
    all.map((button) => {
      const pre = button.parentElement!.querySelector('pre')!;
      const at = button.getBoundingClientRect();
      // Every line of text of the drawer outside this button: the code, the line above and the heading of the section.
      const covered: string[] = [];
      // Below the box of a long description the rest is cut off: only its own section is under the button.
      const walker = document.createTreeWalker(button.closest('section')!, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (button.contains(text) || !text.textContent!.trim() || text.parentElement!.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        // A line of code that scrolls goes on past its block: only what shows counts.
        const clip = text.parentElement!.closest('pre')?.getBoundingClientRect();
        for (const line of range.getClientRects()) {
          const right = Math.min(line.right, clip?.right ?? line.right);
          if (line.left < at.right && right > at.left && line.top < at.bottom && line.bottom > at.top) covered.push(text.textContent!.slice(0, 30));
        }
      }
      const style = getComputedStyle(pre);
      return { covered, padding: [style.paddingTop, style.paddingBottom] };
    })
  );
  expect(found).toEqual(Array.from({ length: 5 }, () => ({ covered: [], padding: ['12px', '12px'] })));
});

test('with the on-screen keyboard up, Save, the line of the caret and the button of a dialog stay above it', async ({ page, lif, app }) => {
  const keyboard = await onScreenKeyboard(page);
  await page.setViewportSize(SIZES.phone);
  const edges = async (locator: Locator) => {
    const box = (await locator.boundingBox())!;
    return { top: box.y, bottom: box.y + box.height };
  };
  const bottom = async (locator: Locator) => (await edges(locator)).bottom;
  await openItem(lif, app, 'Typed below', { body: Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') });
  await openForm(app);
  await typeAtEnd(page, app, ' and more');
  const seen = await keyboard(340);
  await expect.poll(() => bottom(app.edit.save())).toBeLessThanOrEqual(seen.bottom);
  await expect.poll(() => bottom(editor(app).locator('.cm-line').last())).toBeLessThanOrEqual(seen.bottom);
  await keyboard(0);
  await expect.poll(() => bottom(app.edit.save())).toBeGreaterThan(seen.bottom);
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);

  await app.items.drawerMenu().click();
  await app.items.menuEntry('Complete').click();
  const dialog = app.edit.closeDialog('Complete');
  await dialog.getByLabel('Summary').click();
  await keyboard(340);
  await expect.poll(() => bottom(dialog.getByRole('button', { name: 'Complete', exact: true }))).toBeLessThanOrEqual(seen.bottom);
  // Nor is its head lost above what the browser panned.
  expect((await edges(dialog.getByRole('heading', { name: 'Complete item' }))).top).toBeGreaterThanOrEqual(seen.top);

  // A phone in landscape: not even the head and the buttons of the dialog fit, so it scrolls as a whole.
  await keyboard(0);
  await page.setViewportSize({ width: SIZES.phone.height, height: SIZES.phone.width });
  const low = await keyboard(200);
  await expect(dialog).toHaveCSS('overflow-y', 'auto');
  await dialog.evaluate((popup) => popup.scrollTo(0, 0));
  for (const control of [dialog.getByRole('heading', { name: 'Complete item' }), dialog.getByRole('button', { name: 'Close' })]) {
    await expect.poll(async () => (await edges(control)).top).toBeGreaterThanOrEqual(low.top);
    expect(await bottom(control)).toBeLessThanOrEqual(low.bottom);
  }
});

test('with the keyboard up the slash list stays above it, and Enter picks no entry that is out of sight', async ({ page, lif, app }) => {
  const keyboard = await onScreenKeyboard(page);
  await page.setViewportSize(SIZES.phone);
  await openItem(lif, app, 'Typed at the end', { body: Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n') });
  await openForm(app);
  await typeAtEnd(page, app, '\n');
  const seen = await keyboard(340);
  await page.keyboard.type('/');
  const picked = page.locator('.cm-tooltip-autocomplete li[aria-selected]');
  await expect(picked).toBeVisible();
  const edges = () => page.locator('.cm-tooltip-autocomplete').evaluate((list) => [list.getBoundingClientRect().top, list.getBoundingClientRect().bottom]);
  await expect.poll(async () => (await edges())[1]).toBeLessThanOrEqual(seen.bottom);
  expect((await edges())[0]).toBeGreaterThanOrEqual(seen.top);
  // The picked entry is the one in sight: the list does not reach under the head of the sheet, where Enter would pick unseen.
  await expect.poll(() => inSight(picked)).toBe(true);
  // The person scrolls the form until the caret, and with it the list, is out of sight.
  await editor(app).evaluate((text) => {
    let box = text.closest('.cm-editor')!.parentElement!;
    while (box.scrollHeight <= box.clientHeight || !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement!;
    box.scrollTop = 0;
  });
  await expect(picked).not.toBeInViewport();
  await page.keyboard.press('Enter');
  await expect.poll(() => editorText(app)).toMatch(/line 39\n\/\n$/);
});

test('a pan that takes the whole keyboard inset still keeps the slash list out of what is panned off', async ({ page, lif, app }) => {
  const keyboard = await onScreenKeyboard(page);
  // Low, so that a list over the caret would reach into the top that is panned off.
  await page.setViewportSize({ width: SIZES.phone.width, height: 450 });
  await openItem(lif, app, 'Panned all the way', { body: Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n') });
  await openForm(app);
  await typeAtEnd(page, app, '\n');
  // No higher than the pan: the foot of the window stays free.
  const seen = await keyboard(150);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--keyboard-inset'))).toBe('0px');
  await page.keyboard.type('/');
  await expect(page.locator('.cm-tooltip-autocomplete li[aria-selected]')).toBeVisible();
  await expect.poll(async () => (await page.locator('.cm-tooltip-autocomplete').boundingBox())!.y).toBeGreaterThanOrEqual(seen.top);
});

for (const rects of ['layout', 'visible'] as const) {
  test(`pushed all the way up, with client rects counted from the ${rects} top, the slash list shows`, async ({ page, lif, app }) => {
    const keyboard = await onScreenKeyboard(page);
    await page.setViewportSize(SIZES.phone);
    await openItem(lif, app, 'Pushed up', { body: Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n') });
    await openForm(app);
    await typeAtEnd(page, app, '\n');
    const seen = await keyboard(400, { pan: 400, rects });
    await page.keyboard.type('/');
    const picked = page.locator('.cm-tooltip-autocomplete li[aria-selected]');
    await expect(picked).toBeVisible();
    // Parked off the screen, the list counts as visible too: where it stands tells.
    await expect.poll(async () => (await picked.boundingBox())!.y).toBeGreaterThanOrEqual(seen.top);
    await expect.poll(() => inSight(picked)).toBe(true);
  });
}

for (const [pointer, hasTouch] of [['a finger', true], ['a mouse', false]] as const) {
  test.describe(`a wide window under ${pointer}`, () => {
    test.use({ viewport: { width: SIZES.phone.height, height: SIZES.phone.width }, hasTouch });

    test(`the line under the description ${hasTouch ? 'leaves out' : 'gives'} the advice for a hardware keyboard`, async ({ page, lif, app }) => {
      await openItem(lif, app, 'Hinted', { body: 'text' });
      await openForm(app);
      await expect(app.edit.form().getByText('Markdown', { exact: false }).last()).toBeVisible();
      await expect(app.edit.form().getByText('press Escape')).toBeVisible({ visible: !hasTouch });
    });
  });
}

test('on a phone held sideways, with the keyboard up, the sheet keeps to what can be seen and its head scrolls with the form', async ({ page, lif, app }) => {
  const keyboard = await onScreenKeyboard(page);
  await page.setViewportSize({ width: 740, height: 390 });
  await openItem(lif, app, 'Held sideways');
  await openForm(app);
  const seen = await keyboard(220, { pan: 135 });
  const sheet = page.getByRole('dialog').first();
  await expect.poll(async () => (await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(seen.top);
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(seen.bottom + 0.5);
  // Every part comes into the little room there is: the last button of the foot, and the head again.
  for (const part of [sheet.getByRole('button', { name: 'Save', exact: true }), sheet.getByRole('button', { name: 'Close', exact: true })]) {
    await part.scrollIntoViewIfNeeded();
    const at = (await part.boundingBox())!;
    expect(at.y).toBeGreaterThanOrEqual(seen.top);
    expect(at.y + at.height).toBeLessThanOrEqual(seen.bottom + 0.5);
  }
  expect(await sheet.evaluate((panel) => panel.scrollHeight > panel.clientHeight && getComputedStyle(panel.querySelector('[data-sheet-title]')!.parentElement!).position)).toBe('static');
});
