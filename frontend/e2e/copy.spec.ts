import type { Page, Request, Route } from '@playwright/test';
import { expect, test } from './app';

/** Copy an item in the TUI formats (beans-ru8z). */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

// Chromium on Windows puts CR LF on the clipboard for every line break a page writes there.
const clipboard = async (page: Page) => {
  const text = await page.evaluate(() => navigator.clipboard.readText());
  return process.platform === 'win32' ? text.replaceAll('\r\n', '\n') : text;
};
const message = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });
const hint = (page: Page) => page.getByRole('status').filter({ hasText: 'Press a key. Esc cancels.' });
const entry = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name, exact: typeof name === 'string' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Copy by hand' });
const isGraphql = (url: URL) => url.pathname.endsWith('/graphql');
/** The copy query among the requests to the GraphQL endpoint. */
const isCopy = (request: Request) => (request.postData() ?? '').includes('"operationName":"CopyText"');
/** `answer` for the copy query; every other request goes on. */
const onCopy = (page: Page, answer: (route: Route) => unknown) => page.route(isGraphql, async (route) => void (await (isCopy(route.request()) ? answer(route) : route.fallback())));
/** The app's address of an item: the tests reach it under a path prefix. */
const addressOf = (page: Page, id: string) => new URL(`items?item=${id}`, page.url()).href;
// By the title cell: the blocked mark of another row names this item too.
const rowOf = (page: Page, title: string) => page.getByRole('row').filter({ has: page.getByTestId('title').filter({ hasText: new RegExp(title) }) });
/** The text the server renders, which a Go test holds equal to the TUI yank. */
const served = async (lif: { graphql: <T>(q: string) => Promise<T> }, format: string, ...ids: string[]) =>
  (await lif.graphql<{ copyText: string }>(`{ copyText(ids: ${JSON.stringify(ids)}, format: ${format}) }`)).copyText;

async function copyFromRow(page: Page, title: string, name: string) {
  await rowOf(page, title).getByRole('button', { name: /Row actions/ }).click();
  await entry(page, /^Copy( \d+ selected)?$/).click();
  await entry(page, name).click();
}

/** The formats the server renders: the name in the submenu, the key after `y`, the message. */
const FORMATS = [
  ['FULL', 'Item', 'y', 'Copied the item “Parent”.'],
  ['META', 'Front matter', 'm', 'Copied the front matter of “Parent”.'],
  ['TOC', 'Front matter and outline', 't', 'Copied the front matter and outline of “Parent”.'],
  ['LINE', 'ID and title', 'i', 'Copied the ID and title of “Parent”.'],
  ['LIST', 'List with open children', 'l', 'Copied “Parent” with 1 open child (1 done left out).'],
  ['LIST_FULL', 'Open children in full', 'f', 'Copied “Parent” with 1 open child in full (1 done left out).']
] as const;
/** The full names, as the palette lists them. */
const NAMES = ['Copy item', 'Copy front matter', 'Copy front matter and outline', 'Copy ID and title', 'Copy address', 'Copy list with open children', 'Copy open children in full'];

async function family(lif: { create: (title: string, opts?: object) => Promise<string> }) {
  const parent = await lif.create('Parent', { type: 'epic', status: 'todo', body: '## Plan\n\nText of the parent.' });
  const child = await lif.create('Child', { status: 'todo', parent, body: 'Text of the child.' });
  const done = await lif.create('Finished', { status: 'completed', parent, body: 'Old text.' });
  return { parent, child, done };
}

test.describe('copy', () => {
  test('the row menu copies every format as the TUI yanks it, and the address', async ({ page, lif, app }) => {
    const { parent, child, done } = await family(lif);
    await app.goto('/items');
    for (const [format, name, , said] of FORMATS) {
      await copyFromRow(page, 'Parent', name);
      await expect(message(page, said)).toBeVisible();
      expect(await clipboard(page)).toBe(await served(lif, format, parent));
    }
    // Independent of the field: the front matter is the file's without fences and body, the line is the yank line.
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect.poll(() => clipboard(page)).toMatch(new RegExp(`^# ${parent}\ntitle: Parent\nstatus: todo\ntype: epic\n`));
    expect(await clipboard(page)).not.toMatch(/---|Text of the parent/);
    await copyFromRow(page, 'Parent', 'ID and title');
    await expect.poll(() => clipboard(page)).toBe(`${parent} - Parent\n`);
    // Criterion 8: the overview, then in full the file of the item and of each listed child, one heading each.
    await copyFromRow(page, 'Parent', 'List with open children');
    await expect.poll(() => clipboard(page)).toBe(`${parent} - Parent\n  +-- ${child} - Child\n`);
    await copyFromRow(page, 'Parent', 'Open children in full');
    await expect.poll(() => clipboard(page)).toContain(`## ${child} - Child`);
    const full = await clipboard(page);
    expect(full.startsWith(`${parent} - Parent\n  +-- ${child} - Child\n\n## ${parent} - Parent\n\n---\n`)).toBe(true);
    expect(full).toContain('Text of the parent.');
    expect(full).toContain('Text of the child.');
    expect(full).not.toContain(done);
    await copyFromRow(page, 'Parent', 'Address');
    await expect(message(page, 'Copied the address of “Parent”.')).toBeVisible();
    expect(await clipboard(page)).toBe(addressOf(page, parent));
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  });

  test('the item menu and the palette copy the same', async ({ page, lif, app }, info) => {
    const { parent } = await family(lif);
    await app.goto(`/items?item=${parent}`);
    const sheet = page.getByRole('dialog', { name: 'Parent' });
    await sheet.getByRole('button', { name: 'Actions for Parent' }).click();
    await entry(page, 'Copy').click();
    // A phone has no keys: its rows print none.
    await expect(page.getByRole('menu').last().getByRole('separator')).toHaveCount(2);
    await expect(entry(page, 'Front matter').locator('kbd')).toBeVisible({ visible: info.project.name !== 'phone' });
    await entry(page, 'Front matter').click();
    await expect(message(page, 'Copied the front matter of “Parent”.')).toBeVisible();
    expect(await clipboard(page)).toBe(await served(lif, 'META', parent));

    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    await palette.getByRole('option', { name: /^Copy(?! ID$)/ }).click();
    await expect(palette.getByRole('option')).toHaveText(NAMES.map((name) => new RegExp(`^${name}`)));
    // A second run within half a second is a double press to the palette.
    await page.waitForTimeout(600);
    await palette.getByRole('option', { name: /^Copy front matter and outline/ }).click();
    await expect(palette).toHaveCount(0);
    await expect(message(page, 'Copied the front matter and outline of “Parent”.')).toBeVisible();
    expect(await clipboard(page)).toBe(await served(lif, 'TOC', parent));
  });

  test('a typed format name in the palette copies it', async ({ page, lif, app }) => {
    const { parent } = await family(lif);
    await app.goto(`/items?item=${parent}`);
    await expect(page.getByRole('dialog', { name: 'Parent' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').fill('children in full');
    await page.getByRole('option', { name: /^Copy open children in full/ }).click();
    await expect(message(page, 'Copied “Parent” with 1 open child in full (1 done left out).')).toBeVisible();
    expect(await clipboard(page)).toBe(await served(lif, 'LIST_FULL', parent));
  });

  test('`y` names the second keys until one, another key, Escape or a moved focus ends it', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no keys');
    const { parent } = await family(lif);
    await app.goto('/items');
    await rowOf(page, 'Parent').focus();
    for (const [format, , key, said] of FORMATS) {
      await page.keyboard.press('y');
      await expect(hint(page)).toBeVisible();
      await page.keyboard.press(key);
      await expect(hint(page)).toBeHidden();
      await expect(message(page, said)).toBeVisible();
      expect(await clipboard(page)).toBe(await served(lif, format, parent));
    }
    await page.keyboard.press('y');
    await expect(hint(page).getByRole('listitem')).toHaveCount(7);
    await expect(hint(page)).toContainText('Copy “Parent”');
    // Past the life of a message: it waits for the key.
    await page.waitForTimeout(11_000);
    await expect(hint(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(hint(page)).toBeHidden();

    await page.evaluate(() => navigator.clipboard.writeText('untouched'));
    await page.keyboard.press('y');
    await expect(hint(page)).toBeVisible();
    await page.keyboard.press('x');
    await expect(hint(page)).toBeHidden();
    // The cancelled chord took nothing with it: the next second key alone does nothing.
    await page.keyboard.press('m');
    await page.keyboard.press('y');
    await expect(hint(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(hint(page)).toBeHidden();
    await rowOf(page, 'Parent').focus();
    await page.keyboard.press('y');
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await expect(hint(page)).toBeHidden();
    expect(await clipboard(page)).toBe('untouched');

    // On the open item, from its drawer.
    await rowOf(page, 'Parent').click();
    await expect(page.getByRole('dialog', { name: 'Parent' })).toBeVisible();
    await page.keyboard.press('y');
    await page.keyboard.press('Escape');
    // Escape ended the chord alone: the drawer stays.
    await expect(hint(page)).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Parent' })).toBeVisible();
    await page.keyboard.press('y');
    await page.keyboard.press('i');
    await expect.poll(() => clipboard(page)).toBe(`${parent} - Parent\n`);
  });

  test('`y` does nothing in a text field, a dialog, a menu or over an open form', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no keys');
    const { parent } = await family(lif);
    await app.goto('/items');
    await rowOf(page, 'Parent').focus();
    const nothing = async () => {
      await page.keyboard.press('y');
      // The chord's code is loaded by then or never asked for.
      await page.waitForTimeout(300);
      await expect(hint(page)).toBeHidden();
    };
    // Loaded once, so that "nothing" is not only "not yet".
    await page.keyboard.press('y');
    await expect(hint(page)).toBeVisible();
    await page.keyboard.press('Escape');

    await rowOf(page, 'Parent').getByRole('button', { name: /Row actions/ }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await nothing();
    await page.keyboard.press('Escape');
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Legend and keys' })).toBeVisible();
    await nothing();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^View: / }).click();
    await nothing();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Search/ }).first().click();
    await page.getByRole('searchbox').fill('');
    await nothing();
    await expect(page.getByRole('searchbox')).toHaveValue('y');
    await page.getByRole('searchbox').fill('');
    await app.goto(`/items?item=${parent}`);
    await page.getByRole('button', { name: 'Edit item', exact: true }).click();
    const form = page.getByRole('form', { name: 'Edit item' });
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Cancel' }).focus();
    await nothing();
  });

  test('checked rows copy one line each, in the order of the list', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no boxes');
    // Created against the order of the list (priority).
    const low = await lif.create('Gamma', { status: 'todo', priority: 'low' });
    const high = await lif.create('Alpha', { status: 'todo', priority: 'high' });
    await lif.create('Beta', { status: 'todo' });
    await app.goto('/items');
    for (const title of ['Gamma', 'Alpha']) {
      await rowOf(page, title).focus();
      await page.keyboard.press('Space');
    }
    const lines = `${high} - Alpha\n${low} - Gamma\n`;
    await page.keyboard.press('y');
    await expect(hint(page).getByRole('listitem')).toHaveText([/^i/, /^u/]);
    await expect(hint(page)).toContainText('Copy 2 items');
    // `yy` is for one item: here it only cancels.
    await page.keyboard.press('y');
    await expect(hint(page)).toBeHidden();
    await page.keyboard.press('y');
    await page.keyboard.press('i');
    await expect(message(page, 'Copied the ID and title of 2 items.')).toBeVisible();
    expect(await clipboard(page)).toBe(lines);
    expect(await served(lif, 'LINE', high, low)).toBe(lines);

    await rowOf(page, 'Alpha').getByRole('button', { name: /Row actions/ }).click();
    // The menu of the checked rows (D108): Copy closes it as a group of its own, and nothing about one item stands in it.
    await expect(page.getByRole('menu').locator(':scope [role="separator"] + [role="menuitem"]:has-text("Copy 2 selected"):last-child')).toBeVisible();
    await expect(entry(page, 'Delete')).toHaveCount(0);
    await entry(page, 'Copy 2 selected').click();
    await expect(page.getByRole('menu').last().getByRole('menuitem')).toHaveText([/^ID and title/, /^Address/]);
    await entry(page, 'Address').click();
    await expect(message(page, 'Copied the addresses of 2 items.')).toBeVisible();
    expect(await clipboard(page)).toBe(`${addressOf(page, high)}\n${addressOf(page, low)}`);
    // A row that is not checked copies itself.
    await copyFromRow(page, 'Beta', 'Front matter');
    await expect(message(page, 'Copied the front matter of “Beta”.')).toBeVisible();

    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    await palette.getByRole('option', { name: /^Copy/ }).first().click();
    await expect(palette.getByRole('option')).toHaveText([/^Copy ID and title/, /^Copy address/]);
    await page.waitForTimeout(600);
    await palette.getByRole('option', { name: /^Copy ID and title/ }).click();
    await expect.poll(() => clipboard(page)).toBe(lines);
  });

  test('checked rows are copied in the order on screen, also sorted by Blocked and by two columns', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no boxes');
    const blocker = await lif.create('Gamma', { status: 'todo', priority: 'high' });
    await lif.create('Alpha', { status: 'todo' });
    await lif.create('Beta', { status: 'todo' });
    await lif.create('Delta', { status: 'todo', priority: 'low', blockedBy: blocker });
    await app.goto('/items');
    for (const title of ['Alpha', 'Beta', 'Gamma', 'Delta']) {
      await rowOf(page, title).focus();
      await page.keyboard.press('Space');
    }
    const shown = page.getByRole('grid').getByTestId('title');
    const copied = async () => {
      await page.evaluate(() => navigator.clipboard.writeText(''));
      await page.keyboard.press('y');
      await expect(hint(page)).toBeVisible();
      await page.keyboard.press('i');
      await expect.poll(() => clipboard(page)).not.toBe('');
      return (await clipboard(page)).trimEnd().split('\n').map((line) => line.split(' - ')[1]);
    };
    const sortBy = async (column: string, pick: 'menuitemradio' | 'menuitem', name: string) => {
      await page.getByRole('button', { name: new RegExp(`^${column}, column menu`) }).click();
      await page.getByRole(pick, { name }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    };

    await sortBy('Blocked', 'menuitemradio', 'Descending');
    await expect(shown).toHaveText(['Delta', 'Gamma', 'Alpha', 'Beta']);
    expect(await copied()).toEqual(['Delta', 'Gamma', 'Alpha', 'Beta']);

    await sortBy('Title', 'menuitem', 'Then sort by this column');
    await expect(shown).toHaveText(['Delta', 'Alpha', 'Beta', 'Gamma']);
    expect(await copied()).toEqual(['Delta', 'Alpha', 'Beta', 'Gamma']);
  });

  test('`y` pressed before its code has loaded starts nothing over a text field or a form', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no keys');
    const { parent } = await family(lif);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/copy-flow.*\.js$/, async (route) => {
      await held;
      await route.fallback();
    });
    await app.goto(`/items?item=${parent}`);
    const sheet = page.getByRole('dialog', { name: 'Parent' });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('y');
    await sheet.getByRole('button', { name: 'Edit item', exact: true }).click();
    const title = page.getByRole('textbox', { name: 'Title' });
    await title.fill('');
    const code = page.waitForResponse(/copy-flow.*\.js$/);
    release();
    await (await code).finished();
    await title.pressSequentially('fix it');
    await expect(title).toHaveValue('fix it');
    await expect(hint(page)).toHaveCount(0);
  });

  test('a refused clipboard with a failed answer, or no clipboard and no code, leaves no unhandled rejection', async ({ page, lif, app }) => {
    await family(lif);
    const unhandled: string[] = [];
    page.on('pageerror', (error) => unhandled.push(error.message));
    await onCopy(page, (route) => route.abort());
    await app.goto('/items');
    await page.context().clearPermissions();
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect(message(page, 'Could not copy')).toBeVisible();

    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.route(/copy-flow.*\.js$/, (route) => route.abort());
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect(page.getByText(/could not be loaded/i)).toBeVisible();
    expect(unhandled).toEqual([]);
  });

  test('a newer copy wins over one whose text is still on its way', async ({ page, lif, app }) => {
    const { parent } = await family(lif);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked = 0;
    await onCopy(page, async (route) => {
      if (++asked === 1) await held;
      await route.fallback();
    });
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'Item');
    await expect.poll(() => asked).toBe(1);
    await copyFromRow(page, 'Parent', 'ID and title');
    await expect(message(page, 'Copied the ID and title of “Parent”.')).toBeVisible();
    const answered = page.waitForResponse((response) => isCopy(response.request()));
    release();
    await (await answered).finished();
    // Long enough for the older text to have been dealt with.
    await page.waitForTimeout(500);
    expect(await clipboard(page)).toBe(`${parent} - Parent\n`);
    await expect(message(page, /Copied|Could not copy/)).toHaveText(/Copied the ID and title of “Parent”\./);
    await expect(dialog(page)).toHaveCount(0);
  });

  test('`y` says what it needs, and the last message goes when the chord starts', async ({ page, lif, app }, info) => {
    test.skip(info.project.name === 'phone', 'a phone has no keys');
    await family(lif);
    await app.goto('/items');
    await expect(rowOf(page, 'Parent')).toBeVisible();
    await page.keyboard.press('y');
    await expect(message(page, 'Open or check an item to copy it.')).toBeVisible();
    await expect(hint(page)).toHaveCount(0);

    await copyFromRow(page, 'Parent', 'ID and title');
    await expect(message(page, 'Copied the ID and title')).toBeVisible();
    await rowOf(page, 'Parent').focus();
    await page.keyboard.press('y');
    await expect(hint(page)).toBeVisible();
    await expect(message(page, /Copied|Open or check/)).toHaveCount(0);
  });

  test('the message counts the open children and the done ones left out', async ({ page, lif, app }) => {
    const { parent, done } = await family(lif);
    await lif.create('Second child', { status: 'draft', parent });
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'List with open children');
    await expect(message(page, 'Copied “Parent” with 2 open children (1 done left out).')).toBeVisible();
    expect(await clipboard(page)).toBe(await served(lif, 'LIST', parent));

    // The page may be behind the server: a child it still holds for done, but whose line was copied, is not left out.
    await onCopy(page, (route) => route.fulfill({ json: { data: { copyText: `${parent} - Parent\n  +-- ${done} - Finished\n` } } }));
    await copyFromRow(page, 'Parent', 'List with open children');
    await expect(message(page, 'Copied “Parent” with 1 open child.')).toBeVisible();
  });

  test('without an open child both children formats are off with the reason: menu, palette and `y`', async ({ page, lif, app }, info) => {
    const parent = await lif.create('All done', { type: 'epic', status: 'todo' });
    await lif.create('Finished', { status: 'completed', parent });
    await lif.create('Leaf', { status: 'todo' });
    await app.goto('/items');
    for (const title of ['All done', 'Leaf']) {
      await rowOf(page, title).getByRole('button', { name: /Row actions/ }).click();
      await entry(page, 'Copy').click();
      for (const name of ['List with open children', 'Open children in full']) {
        await expect(entry(page, name)).toBeDisabled();
        await expect(entry(page, name)).toHaveAccessibleDescription('No open children');
      }
      await expect(entry(page, 'Front matter')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    if (info.project.name === 'phone') return;

    await page.evaluate(() => navigator.clipboard.writeText('untouched'));
    await rowOf(page, 'Leaf').focus();
    await page.keyboard.press('y');
    await expect(hint(page).getByRole('listitem').filter({ hasText: 'No open children' })).toHaveCount(2);
    await page.keyboard.press('l');
    await expect(hint(page)).toBeVisible();
    expect(await clipboard(page)).toBe('untouched');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').fill('open children');
    const rows = page.getByRole('option', { name: /open children/ });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      await expect(row).toBeDisabled();
      await expect(row).toContainText('No open children');
    }

    // Enter does not run a lesser match in place of the row that is off.
    await lif.create('Copy list with open children of the docs', { status: 'todo' });
    await page.getByRole('combobox').fill('copy list');
    await expect(page.getByRole('option', { name: /of the docs/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Find an item or action' })).toBeVisible();
    await expect(page).not.toHaveURL(/item=/);
  });

  test('the clipboard is written inside the press, before the server has answered', async ({ page, lif, app }, info) => {
    const { parent } = await family(lif);
    // Safari and Firefox refuse a write that starts after an awaited request: note whether it starts in the task of the event.
    await page.addInitScript(() => {
      const seen: boolean[] = [];
      Object.assign(window, { inPress: seen });
      let pressed = false;
      for (const type of ['click', 'keydown']) {
        window.addEventListener(type, () => {
          pressed = true;
          setTimeout(() => (pressed = false), 0);
        }, true);
      }
      const write = navigator.clipboard.write.bind(navigator.clipboard);
      navigator.clipboard.write = (items) => {
        seen.push(pressed);
        return write(items);
      };
    });
    let delayed = 0;
    await onCopy(page, async (route) => {
      delayed++;
      await page.waitForTimeout(700);
      await route.fallback();
    });
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect(message(page, 'Copied the front matter')).toBeVisible();
    expect(await clipboard(page)).toBe(await served(lif, 'META', parent));
    if (info.project.name !== 'phone') {
      await rowOf(page, 'Parent').focus();
      await page.keyboard.press('y');
      await page.keyboard.press('i');
      await expect.poll(() => clipboard(page)).toBe(`${parent} - Parent\n`);
    }
    // Every write started in its press, and the server answered late each time.
    expect(delayed).toBeGreaterThan(0);
    expect(await page.evaluate('window.inPress')).toEqual(info.project.name === 'phone' ? [true] : [true, true]);
  });

  test('a refused clipboard shows the text selected, ready to copy by hand', async ({ page, lif, app }, info) => {
    const { parent } = await family(lif);
    await page.addInitScript(() => {
      navigator.clipboard.write = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    });
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'Open children in full');
    await expect(dialog(page)).toBeVisible();
    const box = dialog(page).getByRole('textbox', { name: 'Text to copy' });
    const text = await served(lif, 'LIST_FULL', parent);
    await expect(box).toHaveValue(text);
    await expect(box).toBeFocused();
    expect(await box.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd, el.scrollTop])).toEqual([0, text.length, 0]);
    await expect(box).not.toBeEditable();
    // The phone dialog fills the screen and the box the dialog; its text is large enough for iOS not to zoom in.
    if (info.project.name === 'phone') {
      expect((await box.boundingBox())!.height).toBeGreaterThan(page.viewportSize()!.height * 0.6);
      expect(await box.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
    }
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(dialog(page)).toHaveCount(0);

    // Over the drawer too: the dialog closes, the item stays open.
    await app.goto(`/items?item=${parent}`);
    await page.getByRole('dialog', { name: 'Parent' }).getByRole('button', { name: 'Actions for Parent' }).click();
    await entry(page, 'Copy').click();
    await entry(page, 'ID and title').click();
    await expect(dialog(page).getByRole('textbox')).toHaveValue(`${parent} - Parent\n`);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Parent' })).toBeVisible();
  });

  test('without an answer or an item it says so and leaves the clipboard', async ({ page, lif, app }) => {
    const { parent } = await family(lif);
    await app.goto('/items');
    await copyFromRow(page, 'Parent', 'ID and title');
    await expect.poll(() => clipboard(page)).toBe(`${parent} - Parent\n`);

    // The server's own answer for an item that is gone.
    await onCopy(page, (route) => route.continue({ postData: route.request().postData()!.replaceAll(parent, 'beans-gone') }));
    await copyFromRow(page, 'Parent', 'Front matter');
    // An item the page never knew has only its ID.
    await expect(message(page, 'Could not copy: beans-gone is gone. The clipboard is unchanged.')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await clipboard(page)).toBe(`${parent} - Parent\n`);
    await page.unrouteAll();

    // A deleted one is named by its title: the server answers for it as it does once the file is gone.
    await onCopy(page, (route) => route.fulfill({ json: { errors: [{ message: `${parent}: item not found` }] } }));
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect(message(page, 'Could not copy: “Parent” is gone. The clipboard is unchanged.')).toBeVisible();
    await page.unrouteAll();

    await lif.stopServer();
    await copyFromRow(page, 'Parent', 'Front matter');
    await expect(message(page, 'Could not copy: The server did not answer. The clipboard is unchanged.')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await clipboard(page)).toBe(`${parent} - Parent\n`);
  });
});
