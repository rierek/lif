import type { Page } from '@playwright/test';
import { answerWrites, refusal, type App } from './pages';
import { test, expect } from './app';

// Task boxes in the read view (beans-uq2u): a tick is one write of the body with the etag of the shown text, and only the marker of
// the clicked box changes. The drawer and the "Read full description" dialog tick alike.

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];

const stored = (lif: Lif, id: string) => async () => (await lif.graphql<{ item: { body: string; etag: string } }>(`{ item(id: "${id}") { body etag } }`))!.item;
const bodyOf = (lif: Lif, id: string) => async () => (await stored(lif, id)()).body;

const details = (app: App) => app.page.getByTestId('details');
const boxes = (app: App) => details(app).getByRole('checkbox');
const box = (app: App, name: string) => details(app).getByRole('checkbox', { name, exact: true });

/** The variables of the writes the page sends. */
function writesOf(page: Page) {
  const sent: Record<string, unknown>[] = [];
  page.on('request', (request) => {
    if (request.postData()?.includes('mutation UpdateItem(')) sent.push(request.postDataJSON().variables.input);
  });
  return sent;
}

/** Holds every write until the returned function is called; then it reaches the server. */
async function holdWrites(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await answerWrites(page, 'UpdateItem', async (route) => {
    await held;
    await route.fallback();
  });
  return release;
}

async function openItem(lif: Lif, app: App, title: string, body: string) {
  const id = await lif.create(title, { body });
  await app.goto(`/items?item=${id}`);
  await expect(app.items.drawerTitle(title)).toBeVisible();
  await expect(boxes(app).first()).toBeEnabled();
  return id;
}

test('a tick switches the marker of that box alone: CRLF, nesting, every list mark, twin lines, none in code', async ({ page, lif, app }) => {
  const lines = ['- [ ] same', '- [ ] same', '* [x] star', '+ [X] plus', '1. [ ] first', '   - [ ] nested', '', '```', '- [ ] in code', '```', ''];
  const id = await openItem(lif, app, 'Bytes', lines.join('\r\n'));
  const before = await stored(lif, id)();
  expect(before.body).toContain('\r\n');
  await expect(boxes(app)).toHaveCount(6);
  for (const name of ['star', 'plus', 'first', 'nested']) await expect(box(app, name)).toHaveCount(1);
  await expect(box(app, 'same')).toHaveCount(2);
  const sent = writesOf(page);

  let expected = before.body;
  // The box in document order, the text of its line before and after. The second of the twin lines goes first.
  const ticks: [number, string, string][] = [
    [1, '- [ ] same\r\n* ', '- [x] same\r\n* '],
    [2, '* [x] star', '* [ ] star'],
    [3, '+ [X] plus', '+ [ ] plus'],
    [4, '1. [ ] first', '1. [x] first'],
    [5, '- [ ] nested', '- [x] nested'],
    [0, '- [ ] same', '- [x] same']
  ];
  for (const [index, from, to] of ticks) {
    expected = expected.replace(from, to);
    const answered = page.waitForResponse((response) => !!response.request().postData()?.includes('mutation UpdateItem('));
    await boxes(app).nth(index).click();
    await (await answered).finished();
    await expect.poll(bodyOf(lif, id)).toBe(expected);
    await expect(boxes(app).nth(index)).toBeChecked({ checked: to.includes('[x]') });
    await expect(boxes(app).nth(index)).toBeFocused();
  }
  expect(sent).toHaveLength(ticks.length);
  expect(sent[0]!.ifMatch).toBe(before.etag);
  expect(lif.run(['show', id])).toContain('+ [ ] plus');
});

test('the box shows the tick at once; meanwhile no box takes a change and the focus stays', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Held', '- [ ] one\n- [ ] two');
  const release = await holdWrites(page);
  const sent = writesOf(page);
  await box(app, 'one').click();
  await expect(box(app, 'one')).toBeChecked();
  await box(app, 'two').click();
  await box(app, 'one').click();
  await expect(box(app, 'one')).toBeChecked();
  await expect(box(app, 'two')).not.toBeChecked();
  await expect(box(app, 'one')).toBeFocused();
  release();
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one\n- [ ] two');
  await expect(box(app, 'one')).toBeFocused();
  expect(sent).toHaveLength(1);
  // The next tick goes on the version the first one made; Space is the keyboard's way.
  await box(app, 'two').press('Space');
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one\n- [x] two');
});

test('a refused tick is taken back and says what the server said', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Refused', '- [ ] one');
  await answerWrites(page, 'UpdateItem', refusal('the body is locked'));
  const sent = writesOf(page);
  await box(app, 'one').click();
  await expect(details(app).getByRole('alert')).toHaveText('the body is locked');
  await expect(box(app, 'one')).not.toBeChecked();
  await expect(box(app, 'one')).toBeEnabled();
  expect(sent).toHaveLength(1);
  expect(await bodyOf(lif, id)()).toBe('- [ ] one');
});

/** The first write waits for the returned function and is then refused; later ones reach the server. */
async function holdThenRefuse(page: Page, message: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let first = true;
  await answerWrites(page, 'UpdateItem', async (route) => {
    if (!first) return route.fallback();
    first = false;
    await held;
    await refusal(message)(route);
  });
  return release;
}

test('a status picked while a tick runs is written although the tick is refused', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Picked meanwhile', '- [ ] one');
  const release = await holdThenRefuse(page, 'the body is locked');
  await box(app, 'one').click();
  await app.edit.pick('Status', 'in-progress');
  release();
  await expect(details(app).getByRole('alert')).toHaveText('the body is locked');
  await expect(box(app, 'one')).not.toBeChecked();
  await expect.poll(async () => (await lif.graphql<{ item: { status: string } }>(`{ item(id: "${id}") { status } }`))!.item.status).toBe('in-progress');
  expect(await bodyOf(lif, id)()).toBe('- [ ] one');
});

test('a refused tick is told in the form opened meanwhile, and under the description until the text changes', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Told in the form', '- [ ] one');
  const release = await holdThenRefuse(page, 'the body is locked');
  await box(app, 'one').click();
  await app.edit.pencil().click();
  await expect(app.edit.form()).toBeVisible();
  release();
  await expect(app.edit.form().getByRole('alert')).toHaveText('the body is locked');
  await app.edit.cancel().click();
  await expect(details(app).getByRole('alert')).toHaveText('the body is locked');
  lif.run(['update', id, '--body', '- [ ] one, reworded']);
  await expect(box(app, 'one, reworded')).toBeVisible();
  await expect(details(app).getByRole('alert')).toHaveCount(0);
});

test('a refused tick is told when the person comes back from another item', async ({ page, lif, app }, info) => {
  test.skip(info.project.name !== 'desk', 'the sheet of a phone covers the list');
  await lif.create('The other one');
  await openItem(lif, app, 'Left behind', '- [ ] one');
  const release = await holdThenRefuse(page, 'the body is locked');
  await box(app, 'one').click();
  await app.items.select('The other one');
  await expect(app.items.drawerTitle('The other one')).toBeVisible();
  const refused = page.waitForResponse((response) => !!response.request().postData()?.includes('mutation UpdateItem('));
  release();
  await refused;
  await app.items.select('Left behind');
  await expect(details(app).getByRole('alert')).toHaveText('the body is locked');
});

test('a refused tick of an item no sheet shows is told in the messages of the app, with its title', async ({ page, lif, app }) => {
  await openItem(lif, app, 'Ticked and left', '- [ ] one');
  const release = await holdThenRefuse(page, 'the body is locked');
  await box(app, 'one').click();
  await app.items.closeButton().click();
  await expect(app.items.drawer()).toHaveCount(0);
  release();
  await expect(page.locator('#messages')).toContainText('“Ticked and left”: the body is locked');
});

test('a running tick is no unsaved form: Status stays usable and Cancel asks nothing', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Running tick', '- [ ] one');
  const release = await holdWrites(page);
  await box(app, 'one').click();
  await app.edit.pencil().click();
  await expect(app.edit.form()).toBeVisible();
  await expect(app.edit.menuButton('Status')).not.toHaveAttribute('aria-disabled', 'true');
  await app.edit.cancel().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Discard changes?' })).toHaveCount(0);
  await expect(box(app, 'one')).toBeChecked();
  release();
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one');
});

test('a tick without an answer says that it may have been saved and is not sent again', async ({ page, lif, app }) => {
  await openItem(lif, app, 'Unanswered', '- [ ] one');
  await answerWrites(page, 'UpdateItem', (route) => route.abort());
  const sent = writesOf(page);
  await box(app, 'one').click();
  await expect(details(app).getByRole('alert')).toHaveText('No answer from the server. The change may have been saved.');
  await expect(box(app, 'one')).not.toBeChecked();
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(1);
});

test('a tick on a text that changed meanwhile shows the current text, without the conflict banner', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Changed', '- [ ] one');
  const release = await holdWrites(page);
  await box(app, 'one').click();
  lif.run(['update', id, '--body', '- [ ] one\n- [ ] theirs']);
  await expect.poll(bodyOf(lif, id)).toContain('theirs');
  release();
  await expect(details(app).getByRole('alert')).toHaveText('The description changed meanwhile; it now shows the current text.');
  await expect(boxes(app)).toHaveCount(2);
  await expect(box(app, 'one')).not.toBeChecked();
  await expect(box(app, 'theirs')).toBeEnabled();
  await expect(app.edit.banner()).toHaveCount(0);
  expect(await bodyOf(lif, id)()).toBe('- [ ] one\n- [ ] theirs');
});

test('the boxes are off while the shown text is older than the stored item', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Older', '- [ ] one');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  // Queries go as GET, so the operation is in the address or in the body.
  await page.route(
    (url) => url.pathname.endsWith('/api/graphql'),
    async (route) => {
      if (`${new URL(route.request().url()).searchParams.get('query')}${route.request().postData()}`.includes('query ItemBody')) await held;
      await route.fallback();
    }
  );
  lif.run(['update', id, '--body', '- [ ] one, reworded']);
  await expect(box(app, 'one')).toBeDisabled();
  release();
  await expect(box(app, 'one, reworded')).toBeEnabled();
});

test('the boxes are off with the reason while the list is not live', async ({ lif, app }) => {
  await openItem(lif, app, 'Offline', '- [ ] one');
  await lif.stopServer();
  await expect(box(app, 'one')).toBeDisabled();
  await expect(details(app).getByTestId('tasks-off')).toHaveText('Task boxes are off. The list may be out of date. Changes are paused.');
  await lif.startServer();
  await expect(box(app, 'one')).toBeEnabled();
  await expect(details(app).getByTestId('tasks-off')).toHaveCount(0);
});

test('the boxes are off with the reason while the item has a conflict', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Conflicted', '- [ ] one');
  const release = await holdWrites(page);
  await app.edit.pick('Status', 'in-progress');
  lif.run(['update', id, '--status', 'draft']);
  release();
  await expect(app.edit.banner()).toBeVisible();
  await expect(box(app, 'one')).toBeDisabled();
  await expect(details(app).getByTestId('tasks-off')).toContainText('This item changed on disk');
});

test('the boxes are off with the reason while a save left without its answer is unfinished', async ({ page, lif, app }) => {
  await page.clock.install();
  await openItem(lif, app, 'Unfinished', '- [ ] one');
  const release = await holdWrites(page);
  await app.edit.pencil().click();
  await app.edit.title().fill('Unfinished, renamed');
  await app.edit.save().click();
  await app.edit.cancel().click();
  await page.clock.runFor(10_000);
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(box(app, 'one')).toBeDisabled();
  await expect(details(app).getByTestId('tasks-off')).toHaveText('Task boxes are off. Still waiting for the server.');
  release();
  await expect(box(app, 'one')).toBeEnabled();
});

test('a form opened while a tick runs starts on the text after it; its own boxes send nothing until Save', async ({ page, lif, app }) => {
  const id = await openItem(lif, app, 'Form', '- [ ] one\n- [ ] two');
  const release = await holdWrites(page);
  const sent = writesOf(page);
  await box(app, 'one').click();
  await app.edit.pencil().click();
  await expect(app.edit.form()).toBeVisible();
  release();
  const editor = app.edit.form().locator('.cm-content');
  await expect(editor.getByRole('checkbox')).toHaveCount(2);
  await expect(editor.getByRole('checkbox').first()).toBeChecked();
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one\n- [ ] two');

  await editor.getByRole('checkbox').nth(1).click();
  await expect(editor.getByRole('checkbox').nth(1)).toBeChecked();
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(1);
  await app.edit.save().click();
  await expect(app.edit.form()).toHaveCount(0);
  await expect.poll(bodyOf(lif, id)).toBe('- [x] one\n- [x] two');
  await expect(app.edit.banner()).toHaveCount(0);
});

test('the dialog ticks like the drawer', async ({ page, lif, app }) => {
  const body = Array.from({ length: 30 }, (_, i) => `- [ ] step ${i}`).join('\n');
  const id = await openItem(lif, app, 'Long list', body);
  await details(app).getByRole('button', { name: 'Read full description' }).click();
  const dialog = page.getByRole('dialog', { name: 'Long list: description' });
  const last = dialog.getByRole('checkbox', { name: 'step 29', exact: true });
  await last.click();
  await expect(last).toBeChecked();
  await expect(last).toBeFocused();
  await expect.poll(bodyOf(lif, id)).toBe(body.replace('[ ] step 29', '[x] step 29'));

  await answerWrites(page, 'UpdateItem', refusal('the body is locked'));
  await last.click();
  await expect(dialog.getByRole('alert')).toBeInViewport();
  await expect(last).toBeChecked();
});

test('on a touch screen the line of a box is a target of 44px', async ({ lif, app, hasTouch }) => {
  test.skip(!hasTouch, 'a fine pointer keeps the compact lines');
  await openItem(lif, app, 'Target', '- [ ] one\n- [ ] two');
  const line = details(app).locator('label').first();
  expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
