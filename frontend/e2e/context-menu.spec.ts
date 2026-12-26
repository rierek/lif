import type { Locator, Page } from '@playwright/test';
import { test, expect } from './app';

// The context menu (beans-zdrg): each test is one criterion of the contract.

const row = (page: Page, title: string) => page.getByRole('row', { name: new RegExp(title) });
const menu = (page: Page) => page.getByRole('menu');
const entries = (page: Page) => page.getByRole('menuitem').allInnerTexts();
const trigger = (within: Page | Locator, title: string) => within.getByRole('button', { name: `Actions for ${title}` }).first();

/** Records whether the browser's own menu was kept from the last right click. */
const watchBrowserMenu = (page: Page) => page.evaluate(() => window.addEventListener('contextmenu', (event) => (document.documentElement.dataset.browserMenu = String(!event.defaultPrevented))));
const browserMenu = (page: Page) => page.locator('html').getAttribute('data-browser-menu');

/** The entries of the ⋯ menu of `title`, then of the menu at the pointer on `on`: they are the same, and the second says the title. */
async function sameByPointer(page: Page, on: Locator, title: string, x = 60) {
  await on.hover();
  await on.locator('[data-row-menu]').first().click();
  await expect(menu(page)).toBeVisible();
  const byButton = await entries(page);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  const box = (await on.boundingBox())!;
  const at = { x: Math.round(box.x + x), y: Math.round(box.y + box.height / 2) };
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect(menu(page)).toHaveAccessibleName(`“${title}”`);
  expect(await entries(page)).toEqual(byButton);
  const popup = (await menu(page).boundingBox())!;
  // At the pointer: it starts there, or ends there where the window has no room.
  expect(Math.min(Math.abs(popup.x - at.x), Math.abs(popup.x + popup.width - at.x))).toBeLessThan(4);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeHidden();
  return byButton;
}

async function project(lif: { create: (title: string, options?: Record<string, string>) => Promise<string> }) {
  const line = await lif.create('demo-line', { type: 'milestone', status: 'in-progress' });
  const epic = await lif.create('demo-epic', { type: 'epic', status: 'in-progress', parent: line });
  const task = await lif.create('demo-task', { type: 'task', status: 'todo', parent: epic });
  return { line, epic, task };
}

test.describe('context menu with a pointer and keys', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desktop only');
  });

  test('11: right click opens the menu of the ⋯ in List, Archive, Start, Roadmap, Board and drawer', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    const old = await lif.create('demo-old', { status: 'completed' });
    await lif.graphql(`mutation { archiveItem(id: "${old}") }`);

    await app.goto('/items');
    const listed = await sameByPointer(page, row(page, 'demo-epic'), 'demo-epic');
    expect(listed).toContain('Set status…\ns');

    await app.goto('/archive');
    await sameByPointer(page, row(page, 'demo-old'), 'demo-old');

    await app.goto('/start');
    // Start lists an item in each section it belongs to.
    await sameByPointer(page, row(page, 'demo-task').first(), 'demo-task');

    await app.goto('/items?view=roadmap');
    const tree = await sameByPointer(page, row(page, 'demo-epic'), 'demo-epic');
    expect(tree.join('|')).toMatch(/Show only items in “demo-epic”\|Expand all below\|Collapse all below\|Show waves/);

    await app.goto('/items?view=board&group=epic');
    const card = page.locator('li[data-board-item]', { hasText: 'demo-task' });
    expect((await sameByPointer(page, card, 'demo-task'))[0]).toContain('Open');
    await sameByPointer(page, page.locator('[data-board-key^="#"]', { hasText: 'demo-epic' }), 'demo-epic');

    await app.goto(`/items?item=${epic}`);
    const child = page.getByRole('dialog').getByRole('grid', { name: 'Children' }).getByRole('row', { name: /demo-task/ });
    // At the type glyph: the title of a child is a link, which keeps the menu of the browser.
    expect((await sameByPointer(page, child, 'demo-task', 14)).join('|')).toContain('Set status…');
  });

  test('11: with a menu open, a right click on another Roadmap row opens the menu of that row', async ({ page, lif, app }) => {
    await project(lif);
    await app.goto('/items?view=roadmap');
    await watchBrowserMenu(page);
    // Rows no pointer has been on: the open menu keeps the pointer from reaching the second one first.
    const rightClick = async (title: string) => {
      const box = (await row(page, title).boundingBox())!;
      await page.mouse.click(box.x + 60, box.y + box.height / 2, { button: 'right' });
    };
    await rightClick('demo-task');
    await expect(menu(page)).toHaveAccessibleName('“demo-task”');
    await rightClick('demo-epic');
    // The first menu may still be on its way out.
    await expect(page.getByRole('menu', { name: '“demo-epic”' })).toBeVisible();
    await expect(menu(page)).toHaveCount(1);
    expect(await browserMenu(page)).toBe('false');
  });

  test('a press with Ctrl on a card, the right click of a Mac, lifts nothing and writes nothing', async ({ page, lif, app }) => {
    const { task } = await project(lif);
    await app.goto('/items?view=board');
    const card = page.locator('li[data-board-item]', { hasText: 'demo-task' });
    const from = (await card.boundingBox())!;
    const to = (await page.locator('[data-column-head="in-progress"]').boundingBox())!;
    await page.keyboard.down('Control');
    await page.mouse.move(from.x + 40, from.y + from.height - 12);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, from.y + from.height - 12, { steps: 8 });
    await expect(page.locator('[data-lifted]')).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up('Control');
    await page.waitForTimeout(500);
    await expect.poll(() => lif.graphql<{ item: { status: string } }>(`{ item(id: "${task}") { status } }`).then((data) => data.item.status)).toBe('todo');
  });

  test('a menu event without a place, as a key sends it, opens at the ⋯ on its first entry; the open ⋯ names its menu', async ({ page, lif, app }) => {
    await project(lif);
    await app.goto('/items');
    await row(page, 'demo-task').evaluate((element) => element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await expect(page.getByRole('menuitem').first()).toBeFocused();
    const button = row(page, 'demo-task').locator('[data-row-menu]');
    const popup = (await menu(page).boundingBox())!;
    const at = (await button.boundingBox())!;
    expect(Math.abs(popup.x + popup.width - (at.x + at.width))).toBeLessThan(4);
    await expect(button).toHaveAttribute('aria-controls', (await menu(page).getAttribute('id'))!);
    await page.keyboard.press('Escape');
    await expect(button).not.toHaveAttribute('aria-controls');
  });

  test('12: Shift+F10 and the menu key open the same menu once, on its first entry', async ({ page, lif, app }) => {
    await project(lif);
    for (const [path, on, title] of [
      ['/items', () => row(page, 'demo-task'), 'demo-task'],
      ['/items?view=roadmap', () => row(page, 'demo-epic'), 'demo-epic'],
      ['/items?view=board', () => page.locator('li[data-board-item]', { hasText: 'demo-task' }).locator('[data-board-target]'), 'demo-task'],
      ['/start', () => row(page, 'demo-task').first(), 'demo-task']
    ] as const) {
      await app.goto(path);
      for (const key of ['Shift+F10', 'ContextMenu']) {
        await on().focus();
        await page.keyboard.press(key);
        await expect(menu(page)).toHaveCount(1);
        await expect(menu(page)).toHaveAccessibleName(`“${title}”`);
        await expect(page.getByRole('menuitem').first()).toBeFocused();
        // Linux sends a `contextmenu` after the key: it opens nothing more.
        await page.evaluate(() => document.activeElement!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
        await page.keyboard.press(key);
        await expect(menu(page)).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(menu(page)).toBeHidden();
        await expect(page.locator(':focus')).toHaveAttribute('data-row-menu', '');
      }
    }
  });

  test('12: a menu opened by a key holds the focus from the moment it is in the page', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await app.goto(`/items?item=${epic}`);
    const button = page.getByRole('dialog').getByRole('grid', { name: 'Children' }).locator('[data-row-menu]').first();
    // The first opening loads the code; the second is drawn at once.
    for (const _ of [1, 2]) {
      await button.focus();
      const inside = page.evaluate(
        () =>
          new Promise<boolean>((done) =>
            new MutationObserver((_, observer) => {
              const shown = document.querySelector('[role="menu"][data-open]');
              if (!shown) return;
              observer.disconnect();
              done(shown.contains(document.activeElement));
            }).observe(document.body, { childList: true, subtree: true })
          )
      );
      await page.keyboard.press('Enter');
      expect(await inside).toBe(true);
      await page.keyboard.press('Escape');
      await expect(menu(page)).toHaveCount(0);
    }
  });

  test('12: keys typed while the menu still comes in keep their place, in a submenu too', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await lif.create('demo-second', { type: 'task', status: 'todo', parent: epic });
    await app.goto(`/items?item=${epic}`);
    // The last child can go up: its "To the top" is the first entry of the submenu.
    const button = page.getByRole('dialog').getByRole('grid', { name: 'Children' }).locator('[data-row-menu]').last();
    for (const _ of [1, 2, 3]) {
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(menu(page)).toBeVisible();
      await page.keyboard.press('m');
      await page.keyboard.press('ArrowRight');
      // Past the entry of the menu, when it would mark its first entry.
      await page.waitForTimeout(500);
      await expect(page.getByRole('menuitem', { name: 'To the top', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(menu(page)).toHaveCount(0);
    }
  });

  test('12: column heads of List, Board and Roadmap take right click and Shift+F10', async ({ page, lif, app }) => {
    await project(lif);
    for (const [path, head] of [
      ['/items', 'title'],
      ['/items?view=board', 'todo'],
      ['/items?view=roadmap', 'status']
    ] as const) {
      await app.goto(path);
      const button = page.locator(`[data-column-head="${head}"]`);
      await button.click({ button: 'right' });
      await expect(menu(page)).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(menu(page)).toBeHidden();
      await button.focus();
      await page.keyboard.press('Shift+F10');
      await expect(menu(page)).toHaveCount(1);
      await expect(page.locator('[role^="menuitem"]').first()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu(page)).toBeHidden();
      await expect(button).toBeFocused();
    }
  });

  test('13 and 14: right click acts on that row alone, on one of the checked rows on all of them (D108)', async ({ page, lif, app }) => {
    await lif.create('demo-alpha');
    await lif.create('demo-beta');
    await lif.create('demo-gamma');
    await app.goto('/items');
    const boxes = [page.getByRole('checkbox', { name: 'Select demo-alpha' }), page.getByRole('checkbox', { name: 'Select demo-beta' })];
    for (const box of boxes) await box.check();

    await row(page, 'demo-gamma').click({ button: 'right' });
    await expect(menu(page)).toHaveAccessibleName('“demo-gamma”');
    await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Set status…' }).click();
    const palette = page.getByRole('dialog', { name: 'Find an item or action' });
    await expect(palette).toContainText('demo-gamma');
    await expect(palette).not.toContainText('selected items');
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();
    for (const box of boxes) await expect(box).toBeChecked();

    const many = ['Set status…', 'Set type…', 'Set priority…', 'Move to parent…', 'Edit tags…', 'Copy 2 selected'];
    for (const open of [() => row(page, 'demo-alpha').click({ button: 'right' }), () => row(page, 'demo-beta').locator('[data-row-menu]').click()]) {
      await open();
      await expect(menu(page)).toHaveAccessibleName('2 selected items');
      expect((await entries(page)).map((text) => text.split('\n')[0])).toEqual(many);
      await page.keyboard.press('Escape');
      await expect(menu(page)).toBeHidden();
    }
    await row(page, 'demo-alpha').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Set priority…' }).click();
    await expect(palette).toContainText('2 selected items');
  });

  test('14: checked rows of the Archive have their copy alone, as archived items take no step', async ({ page, lif, app }) => {
    for (const title of ['demo-alpha', 'demo-beta']) await lif.graphql(`mutation { archiveItem(id: "${await lif.create(title, { status: 'completed' })}") }`);
    await app.goto('/archive');
    for (const title of ['demo-alpha', 'demo-beta']) await page.getByRole('checkbox', { name: `Select ${title}` }).check();
    await row(page, 'demo-beta').click({ button: 'right' });
    await expect(menu(page)).toHaveAccessibleName('2 selected items');
    await expect(page.getByRole('menuitem')).toHaveText(['Copy 2 selected']);
  });

  test("15: the browser's own menu stays with Shift, on links, fields, the description, selected text and group heads", async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await lif.graphql(`mutation { updateItem(id: "${epic}", input: { body: "Some description text" }) { id } }`);
    await app.goto('/items');
    await watchBrowserMenu(page);
    const stays = async (target: Locator, modifiers: 'Shift'[] = []) => {
      await target.click({ button: 'right', modifiers });
      expect(await browserMenu(page)).toBe('true');
      await expect(menu(page)).toHaveCount(0);
    };
    const title = row(page, 'demo-task').getByText('demo-task', { exact: true });
    await stays(title, ['Shift']);
    // Text a person has selected.
    await title.evaluate((element) => window.getSelection()!.selectAllChildren(element));
    await stays(title);
    await page.evaluate(() => window.getSelection()!.removeAllRanges());
    // A group head of the list and the search field.
    await stays(page.getByTestId('section').first());
    await page.getByRole('button', { name: 'Search this list' }).click();
    await stays(page.getByRole('searchbox', { name: 'Search this list' }));

    await app.goto(`/items?item=${epic}`);
    await watchBrowserMenu(page);
    const drawer = page.getByRole('dialog', { name: 'demo-epic' });
    await stays(drawer.getByRole('link', { name: 'demo-task' }));
    await stays(drawer.getByText('Some description text'));
  });

  // Drawing 2,000 rows with a button each took a third longer, so a row builds its ⋯ once the pointer or the focus is on it.
  test('16: every item row of the Roadmap offers its ⋯ on hover, focus or the open item, and draws it only then', async ({ page, lif, app }) => {
    await project(lif);
    await app.goto('/items?view=roadmap');
    const items = page.getByRole('treegrid').getByRole('row').filter({ hasText: /demo-/ });
    await expect(items).toHaveCount(3);
    // The cursor row alone has its button before anyone comes.
    await expect(page.getByRole('treegrid').getByRole('button', { name: /^Actions for / })).toHaveCount(1);
    for (let at = 0; at < 3; at++) {
      await items.nth(at).hover();
      await expect(items.nth(at).getByRole('button', { name: /^Actions for / })).toHaveCSS('opacity', '1');
    }
    const button = trigger(row(page, 'demo-task'), 'demo-task');
    await page.mouse.move(0, 0);
    await expect(button).toHaveCSS('opacity', '0');
    await row(page, 'demo-task').hover();
    await expect(button).toHaveCSS('opacity', '1');
    await page.mouse.move(0, 0);
    // The keyboard: the cursor row's button is the one tab stop and shows.
    await row(page, 'demo-line').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 'demo-task')).toBeFocused();
    await expect(button).toHaveCSS('opacity', '1');
    // The roving cursor: only the cursor row's button is a tab stop.
    await expect(button).toHaveAttribute('tabindex', '0');
    await expect(trigger(row(page, 'demo-epic'), 'demo-epic')).toHaveAttribute('tabindex', '-1');
    // The arrow on the button opens its menu and leaves the tree where it is.
    await button.focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  });

  for (const [view, path] of [['List', '/items'], ['Start', '/start'], ['Roadmap', '/items?view=roadmap']] as const) {
    // Each pick is the first of its page: the parts it opens have never been drawn.
    test(`in ${view} Edit, Scrap and Complete take the keys typed right after the pick`, async ({ page, lif, app }) => {
      await project(lif);
      const pick = async (entry: string) => {
        await app.goto(path);
        // Start lists an item in each section it belongs to.
        await row(page, 'demo-task').first().click({ button: 'right' });
        await page.getByRole('menuitem', { name: entry }).click();
        await expect(menu(page)).toHaveCount(0);
      };
      await pick('Edit');
      await page.keyboard.type('zq');
      await expect(page.getByRole('form', { name: 'Edit item' }).getByRole('textbox', { name: 'Title' })).toHaveValue(/zq/);
      for (const entry of ['Scrap', 'Complete']) {
        await pick(entry);
        // `n` on the page would open the form of a new item.
        await page.keyboard.type('n');
        await expect(page.getByRole('dialog', { name: `${entry} item` })).toBeVisible();
        await page.waitForTimeout(500);
        expect(new URL(page.url()).searchParams.has('new')).toBe(false);
      }
    });
  }

  test('parts put in place for a menu do not draw anew what is open', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await app.goto(`/items?item=${epic}`);
    const sheet = page.getByRole('dialog', { name: 'demo-epic' });
    await expect(sheet).toBeVisible();
    await sheet.evaluate((element) => (element.dataset.drawn = 'once'));
    // The first hover of a row button puts the parts in place.
    await row(page, 'demo-task').first().locator('[data-row-menu]').first().hover();
    await page.waitForTimeout(1000);
    await expect(page.locator('[role="dialog"][data-drawn="once"]')).toHaveCount(1);
  });

  test('a scope chosen during a search shows the way to the element once the search is gone', async ({ page, lif, app }) => {
    await project(lif);
    await app.goto('/items?view=roadmap');
    await row(page, 'demo-line').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Collapse all below' }).click();
    await page.getByRole('button', { name: 'Search this list' }).click();
    const search = page.getByRole('searchbox', { name: 'Search this list' });
    await search.fill('demo-task');
    await expect(row(page, 'demo-task')).toBeVisible();
    await row(page, 'demo-epic').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Show only items in “demo-epic”' }).click();
    await search.fill('');
    await expect(row(page, 'demo-task')).toBeVisible();
  });

  test('the Roadmap folds all below a row; a filter locks the folds, a scope does not', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await lif.create('zebra', { type: 'task', status: 'todo', parent: (await lif.create('demo-feature', { type: 'feature', status: 'todo', parent: epic })) });
    await lif.create('demo-beside', { type: 'milestone', status: 'in-progress' });
    await app.goto('/items?view=roadmap');
    const act = async (title: string, entry: string) => {
      await row(page, title).click({ button: 'right' });
      await page.getByRole('menuitem', { name: entry }).click();
      await expect(menu(page)).toBeHidden();
    };
    await act('demo-line', 'Collapse all below');
    await expect(row(page, 'demo-epic')).toBeHidden();
    await act('demo-line', 'Expand all below');
    await expect(row(page, 'zebra')).toBeVisible();
    await act('demo-line', 'Collapse all below');
    // "Show only items in …" keeps the view and opens the way to the element, whatever was folded.
    await act('demo-line', 'Expand all below');
    await row(page, 'demo-epic').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, 'demo-task')).toBeHidden();
    await act('demo-epic', 'Show only items in “demo-epic”');
    await expect(page.getByRole('treegrid', { name: 'Roadmap' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(epic));
    await expect(row(page, 'demo-beside')).toHaveCount(0);
    await expect(row(page, 'demo-line')).toBeVisible();
    await expect(row(page, 'demo-task')).toBeVisible();
    // Folds are free under a scope.
    await row(page, 'demo-epic').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, 'demo-task')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(row(page, 'demo-task')).toBeVisible();
    // A search locks them.
    await page.getByRole('button', { name: 'Search this list' }).click();
    await page.getByRole('searchbox', { name: 'Search this list' }).fill('zebra');
    await expect(row(page, 'demo-task')).toHaveCount(0);
    await row(page, 'demo-feature').click({ button: 'right' });
    for (const name of ['Expand all below', 'Collapse all below']) {
      await expect(page.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByRole('menuitem', { name })).toHaveAccessibleDescription('The filter decides what is open.');
    }
  });
});

test.describe('context menu on touch', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
  });

  test('15: a held finger keeps the menu of the browser, and the ⋯ shows without hover', async ({ page, lif, app }) => {
    await project(lif);
    await app.goto('/items?view=roadmap');
    await watchBrowserMenu(page);
    // Nothing hovers: every item row has its ⋯ from the start, 44 px to tap.
    const all = page.getByRole('treegrid').getByRole('button', { name: /^Actions for / });
    await expect(all).toHaveCount(3);
    for (let at = 0; at < 3; at++) await expect(all.nth(at)).toHaveCSS('opacity', '1');
    // Headless Chromium makes no `contextmenu` of a held finger; this is what Android sends while the finger is down.
    const kept = await row(page, 'demo-task').evaluate((element) => {
      element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      return element.dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    });
    expect(kept).toBe(true);
    await expect(menu(page)).toHaveCount(0);
  });

  test('17: a tap outside an open menu closes it and nothing else happens', async ({ page, lif, app }) => {
    const { epic } = await project(lif);
    await lif.create('demo-other', { type: 'task', status: 'todo', parent: epic });
    const tapOutside = async (on: Locator, x = 60) => {
      await expect(menu(page).first()).toBeVisible();
      const box = (await on.boundingBox())!;
      await page.touchscreen.tap(box.x + x, box.y + box.height / 2);
      await expect(menu(page)).toHaveCount(0);
      await page.waitForTimeout(400);
    };
    // In the drawer: the menu of one child, then a tap on the other child's row.
    await app.goto(`/items?item=${epic}`);
    const drawer = page.getByRole('dialog', { name: 'demo-epic' });
    const children = drawer.getByRole('grid', { name: 'Children' }).getByRole('row');
    await trigger(children.filter({ hasText: 'demo-other' }), 'demo-other').tap();
    await tapOutside(children.filter({ hasText: 'demo-task' }));
    await expect(page.getByRole('dialog', { name: 'demo-task' })).toHaveCount(0);
    expect(new URL(page.url()).searchParams.getAll('item')).toEqual([epic]);
    // The same with its submenu open.
    await trigger(children.filter({ hasText: 'demo-other' }), 'demo-other').tap();
    await page.getByRole('menuitem', { name: 'Copy' }).tap();
    await expect(menu(page)).toHaveCount(2);
    await tapOutside(drawer.getByRole('heading', { name: 'demo-epic' }));
    await expect(drawer).toBeVisible();
    expect(new URL(page.url()).searchParams.getAll('item')).toEqual([epic]);
    // The status menu of the drawer head, which opens from its own control: a tap on Close only closes the menu.
    await drawer.getByRole('button', { name: /^Status:/ }).tap();
    await tapOutside(drawer.getByRole('button', { name: 'Close', exact: true }), 8);
    await expect(drawer).toBeVisible();
    // In the list.
    await app.goto('/items');
    await row(page, 'demo-other').locator('[data-row-menu]').tap();
    await tapOutside(row(page, 'demo-task'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
