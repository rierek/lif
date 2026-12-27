import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { closeColumns, ItemToolbarPage, openColumns } from './pages';

// The item drawer and its URL (`/items?item=<id>`): open, switch, close, history, focus, not-found.
// The docked column (a list that stays usable beside the drawer) exists from md up: those tests skip on the phone project.

const historyLength = (page: Page) => page.evaluate(() => history.length);
const itemParam = (page: Page) => new URL(page.url()).searchParams.get('item');

async function seed(lif: { create: (title: string, opts?: { status?: string; type?: string }) => Promise<string> }) {
  const a = await lif.create('Drawer Alpha', { status: 'todo', type: 'task' });
  const b = await lif.create('Drawer Bravo', { status: 'todo', type: 'task' });
  return { a, b };
}

test.describe('item drawer', () => {
  test('a finger that jitters as it taps keeps its tap: the drawer claims no move before it is a drag', async ({ page, app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'a finger');
    const id = await lif.create('Jitter');
    await app.goto(`/items?item=${id}`);
    // iOS Safari sends no click once a move of the touch was cancelled, so what counts is who cancels which move.
    const cancelled = await page.getByRole('dialog').getByRole('button', { name: 'Close' }).evaluate((button) => {
      const { x, y } = button.getBoundingClientRect();
      const send = (type: string, down: number) => {
        const touch = new Touch({ identifier: 1, target: button, clientX: x + 8, clientY: y + 8 + down });
        return !button.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [touch], changedTouches: [touch] }));
      };
      send('touchstart', 0);
      const moves = { jitter: send('touchmove', 2), drag: send('touchmove', 40) };
      send('touchend', 40);
      return moves;
    });
    expect(cancelled).toEqual({ jitter: false, drag: true });
  });

  test('at 320 px nothing in the drawer scrolls sideways, also with a long file name', async ({ page, app, lif }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const id = await lif.create('Onetitlewordsolongthatthefilenameoffersnoplacetobreakit', { status: 'todo' });
    await app.goto(`/items?item=${id}`);
    await expect(page.getByTestId('path')).toContainText(id);
    expect(await page.getByRole('dialog').evaluate((sheet) => Math.max(...[sheet, ...sheet.querySelectorAll('*')].map((el) => (getComputedStyle(el).overflowX === 'auto' || getComputedStyle(el).overflowY === 'auto' ? el.scrollWidth - el.clientWidth : 0))))).toBe(0);
  });

  test('the drawer docks only while the list keeps its width beside it (beans-ugtn)', async ({ page, app, lif }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone has the sheet at every width');
    await lif.create('Narrow item');
    await page.setViewportSize({ width: 820, height: 900 });
    await app.goto('/items');
    await app.items.row('Narrow item').click();
    const modal = page.locator('[role="dialog"][data-swipe-direction]');
    const column = page.getByRole('complementary', { name: 'Item' });
    await expect(modal).toBeVisible();
    await expect(column).toHaveCount(0);
    // Room again: the same open item moves beside the list.
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(column.getByRole('heading', { name: 'Narrow item' })).toBeVisible();
  });

  test('under a coarse pointer the column heads and the drawer controls take a 44 px hit area (beans-ph9f)', async ({ page, app, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'touch only');
    const id = await lif.create('Touch item');
    await app.goto('/items');
    /** The points 21 px above, below, left and right of the centre still press the control. */
    const reaches = (name: string | RegExp) =>
      page.getByRole('button', { name }).first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
        return [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => {
          const hit = document.elementFromPoint(x + dx!, y + dy!);
          return hit === el || el.contains(hit);
        });
      });
    await expect(app.items.row('Touch item')).toBeVisible();
    expect(await reaches(/^Title, column menu/), 'column head').toBe(true);
    await app.items.row('Touch item').click();
    await expect(app.items.drawerTitle('Touch item')).toBeVisible();
    // One line at both phone widths: ID, Edit and the menu stand beside Close, so Tab goes as the eye does. The sheet has no Expand.
    const middle = async (name: string) => {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      return box.y + box.height / 2;
    };
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole('button', { name: 'Expand', exact: true })).toHaveCount(0);
      for (const name of [`Copy the id ${id}`, 'Edit item', 'Actions for Touch item', 'Close']) {
        await expect.poll(() => reaches(name), `${name} at ${width}`).toBe(true);
      }
      await expect.poll(async () => Math.abs((await middle('Edit item')) - (await middle('Close'))), `one line at ${width}`).toBeLessThan(4);
    }
  });

  test('on a phone the priority word leaves the drawer head only beside a symbol, and stays in the form (beans-ph9f)', async ({ page, app, lif }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    for (const [priority, head] of [['high', false], ['normal', true]] as const) {
      const id = await lif.create(`Priority ${priority}`, { priority });
      await app.goto(`/items?item=${id}`);
      const drawer = page.getByRole('dialog');
      // A word hidden for the eye is 1 px wide.
      const shown = async () => (await drawer.getByTestId('priority').locator('..').boundingBox())!.width > 10;
      await expect(drawer.getByTestId('priority')).toHaveText(priority);
      expect(await shown(), `head ${priority}`).toBe(head);
      await drawer.getByRole('button', { name: 'Edit' }).click();
      await expect(app.edit.form()).toBeVisible();
      await expect.poll(shown, `form ${priority}`).toBe(true);
    }
  });

  test('a link and a box in the drawer show the 2 px focus ring by keyboard (beans-lx4u)', async ({ page, app, lif }) => {
    const parent = await lif.create('Ring parent', { type: 'epic' });
    const id = await lif.create('Ring child', { parent, body: '- [ ] one' });
    await app.goto(`/items?item=${id}`);
    const drawer = app.items.drawer();
    const link = drawer.getByRole('link', { name: 'Ring parent' });
    const box = drawer.getByRole('checkbox');
    // The ring's colour is the focus token; its contrast on the drawer is what the token is chosen for.
    const ring = () => page.evaluate(() => getComputedStyle(document.activeElement!).outline);
    for (const target of [link, box]) {
      await expect(target).toBeVisible();
      await target.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(target).toBeFocused();
      expect(await ring()).toMatch(/solid 2px$/);
    }
  });

  test('a load with item=<id> shows the list and the drawer on that item, the row selected', async ({ lif, app }) => {
    const { a } = await seed(lif);
    await app.goto(`/items?item=${a}`);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    await expect(app.items.domRow('Drawer Bravo')).toBeVisible();
    await expect(app.items.selectedRow()).toContainText('Drawer Alpha');
    await expect(app.items.selectedRow()).toHaveAttribute('aria-current', 'true');
  });

  test('a row click opens the drawer with one new history entry and focus in the drawer', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items');
    await expect(app.items.domRow('Drawer Alpha')).toBeVisible();
    const before = await historyLength(page);

    await app.items.select(/Drawer Alpha/);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    expect(itemParam(page)).not.toBeNull();
    expect(await historyLength(page)).toBe(before + 1);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeFocused();
  });

  test('the title takes a focus ring only when the focus is visible: Enter on a row shows it, a click does not', async ({ page, lif, app }, testInfo) => {
    await seed(lif);
    await app.goto('/items');
    const title = app.items.drawerTitle('Drawer Alpha');
    const visible = () => title.evaluate((el) => el.matches(':focus-visible'));

    await app.items.domRow('Drawer Alpha').focus();
    await page.keyboard.press('Enter');
    await expect(title).toBeFocused();
    expect(await visible()).toBe(true);
    await expect(title).not.toHaveCSS('outline-style', 'none');

    await app.items.closeButton().click();
    await expect(app.items.drawer()).toBeHidden();
    await app.items.select(/Drawer Alpha/);
    await expect(title).toBeFocused();
    if (testInfo.project.name === 'desk') {
      expect(await visible()).toBe(false);
      await expect(title).toHaveCSS('outline-style', 'none');
    }
  });

  test('Enter on a focused row opens the drawer', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items');
    await app.items.domRow('Drawer Alpha').focus();
    await page.keyboard.press('Enter');
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    expect(itemParam(page)).not.toBeNull();
  });

  test('Back after an open closes the drawer in one step and keeps search and sort', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items?q=Drawer&sort=-title');
    await expect(app.items.domRow('Drawer Alpha')).toBeVisible();
    const list = page.url();
    const sort = () => new URL(page.url()).searchParams.getAll('sort');
    expect(sort()).toEqual(['-title']);

    await app.items.select(/Drawer Alpha/);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    expect(sort()).toEqual(['-title']);
    await page.goBack();
    await expect(app.items.drawer()).toBeHidden();
    expect(page.url()).toBe(list);
    expect(sort()).toEqual(['-title']);
    await expect(app.items.domRow('Drawer Alpha')).toBeFocused();
    await expect(new ItemToolbarPage(page).search()).toHaveValue('Drawer');
  });

  test('on the phone the drawer is a modal overlay: it covers the list and takes it from the accessibility tree', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the docked column is the layout of the desk project');
    const { a } = await seed(lif);
    await app.goto(`/items?item=${a}`);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(0);
    const row = (await app.items.domRow('Drawer Alpha').boundingBox())!;
    const drawer = (await app.items.drawer().boundingBox())!;
    // It overlays the list: it starts inside the row's width instead of beside it.
    expect(drawer.x).toBeLessThan(row.x + row.width);
  });

  for (const how of ['button', 'Escape'] as const) {
    test(`closing with ${how} after an open from the list steps back one entry`, async ({ page, lif, app }) => {
      await seed(lif);
      await app.goto('/items');
      await app.items.select(/Drawer Alpha/);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

      if (how === 'button') await app.items.closeButton().click();
      else await page.keyboard.press('Escape');
      await expect(app.items.drawer()).toBeHidden();
      expect(itemParam(page)).toBeNull();
      await page.goForward();
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
    });

    test(`closing with ${how} after a load with item replaces the entry`, async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      const before = await historyLength(page);

      if (how === 'button') await app.items.closeButton().click();
      else await page.keyboard.press('Escape');
      await expect(app.items.drawer()).toBeHidden();
      await expect(page).toHaveURL(app.url('/items'));
      expect(await historyLength(page)).toBe(before);
    });
  }

  test('on close focus returns to the item row', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items');
    await app.items.select(/Drawer Bravo/);
    await expect(app.items.drawerTitle('Drawer Bravo')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.items.drawer()).toBeHidden();
    await expect(app.items.domRow('Drawer Bravo')).toBeFocused();
  });

  test('two quick clicks on Close step back once and keep the search', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items?q=Drawer');
    const list = page.url();
    await app.items.select(/Drawer Alpha/);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

    await app.items.closeButton().click({ clickCount: 2 });
    await expect(app.items.drawer()).toBeHidden();
    expect(page.url()).toBe(list);
    await expect(new ItemToolbarPage(page).search()).toHaveValue('Drawer');
  });

  test('after a load with item focus returns to that row at close', async ({ page, lif, app }) => {
    const { b } = await seed(lif);
    await app.goto(`/items?item=${b}`);
    await expect(app.items.drawerTitle('Drawer Bravo')).toBeVisible();
    await app.items.closeButton().click();
    await expect(app.items.drawer()).toBeHidden();
    await expect(app.items.domRow('Drawer Bravo')).toBeFocused();
  });

  for (const [name, path] of [
    ['filtered out', (a: string) => `/items?q=Bravo&item=${a}`],
    ['of no item', () => '/items?item=nope-1']
  ] as const) {
    test(`on close with the item ${name} the focus lands in the table`, async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(path(a));
      await expect(app.items.drawer()).toBeVisible();
      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      await expect(app.items.table().locator(':focus')).toHaveCount(1);
    });
  }

  test('on close with a search that finds nothing the focus lands in the search box', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items?q=zzzzzz&item=nope-1');
    await expect(app.items.drawer()).toBeVisible();
    await app.items.closeButton().click();
    await expect(app.items.drawer()).toBeHidden();
    await expect(new ItemToolbarPage(page).search()).toBeFocused();
  });

  test('item=<id> of no item shows that it does not exist, with the id and a working close button', async ({ page, lif, app }) => {
    await seed(lif);
    await app.goto('/items?item=nope-1');
    await expect(app.items.drawer().getByText('This item does not exist.')).toBeVisible();
    await expect(app.items.drawer()).toContainText('nope-1');
    await app.items.closeButton().click();
    await expect(app.items.drawer()).toBeHidden();
    expect(itemParam(page)).toBeNull();
    await expect(app.items.domRow('Drawer Alpha')).toBeVisible();
  });

  test('an open item that is deleted shows that it does not exist, without a console error', async ({ page, lif, app }) => {
    const { a } = await seed(lif);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await app.goto(`/items?item=${a}`);
    await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

    lif.run(['delete', '-f', a]);
    await expect(app.items.drawer().getByText('This item does not exist.')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('an open item that is archived leaves the list and the drawer shows it as the server has it, without a console error', async ({ page, lif, app }) => {
    const done = await lif.create('Drawer Done', { status: 'completed', type: 'task' });
    await lif.create('Drawer Other', { status: 'todo', type: 'task' });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawerTitle('Drawer Done')).toBeVisible();

    lif.run(['archive']);
    await expect(app.items.row(/Drawer Done/)).toHaveCount(0);
    // The server keeps the item: no row names it any more, so the head takes the answer about it.
    await expect(app.items.drawer().getByText('Archived', { exact: true })).toBeVisible();
    await expect(app.items.drawer().getByRole('heading', { name: 'Drawer Done' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the drawer ends inside the window and only its body scrolls, the header stays', async ({ page, lif, app }) => {
    const id = await lif.create('Drawer Long', { type: 'epic' });
    // Children make the body long whatever the description preview cuts.
    for (let n = 0; n < 30; n++) await lif.create(`Child ${n}`, { parent: id });
    await app.goto(`/items?item=${id}`);
    const drawer = app.items.drawer();
    await expect(app.items.drawerTitle('Drawer Long')).toBeVisible();
    // The bottom edge is on screen (border and radius with it), at scroll 0 of the page and of the body.
    await expect(async () => {
      const box = (await drawer.boundingBox())!;
      const room = page.viewportSize()!.height - (box.y + box.height);
      expect(room).toBeGreaterThanOrEqual(0);
      expect(room).toBeLessThanOrEqual(24);
    }).toPass();
    expect(await drawer.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await drawer.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const head = (await app.items.drawerTitle('Drawer Long').boundingBox())!;
    const top = (await drawer.boundingBox())!.y;
    // The line with type, priority and ID sits above the title.
    expect(head.y - top).toBeLessThan(80);
  });

  test('Tab walks the header as the eye reads it: Copy ID, Edit item, item menu, Expand on a desk, Close', async ({ page, lif, app }, testInfo) => {
    const expand = testInfo.project.name === 'phone' ? [] : ['Expand'];
    const id = await lif.create('Drawer Order');
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Drawer Order')).toBeVisible();
    const copy = app.items.drawer().getByRole('button', { name: /copy/i }).first();
    await copy.focus();
    await expect(app.items.drawer().getByRole('button', { name: 'Expand', exact: true })).toHaveCount(expand.length);
    for (const name of ['Edit item', /^Actions for /, ...expand, 'Close']) {
      await page.keyboard.press('Tab');
      await expect(app.items.drawer().getByRole('button', { name })).toBeFocused();
    }
    const xs = await app.items.drawer().locator('[data-testid=item-meta] button, button[aria-label=Expand], button[aria-label=Close]').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
    expect(xs).toEqual([...xs].sort((x, y) => x - y)); // the DOM order is left to right
  });

  test.describe('docked column', () => {
    test.beforeEach(({}, testInfo) => {
      test.skip(testInfo.project.name === 'phone', 'the docked column and the usable list need md and above');
    });

    test('a docked drawer leaves the title room: the narrow columns apply while it is open, the full set returns at close', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto('/items');
      const title = page.getByRole('columnheader', { name: 'Title' });
      const type = page.getByRole('columnheader', { name: 'Type' });
      const sideways = () => page.locator('[role="grid"]').evaluate((grid) => grid.parentElement!.scrollWidth > grid.parentElement!.clientWidth);
      await expect(type).toBeVisible();

      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      await expect(type).toBeHidden();
      await expect(page).not.toHaveURL(/[?&](show|hide)=/); // a default, not a choice: nothing is written
      expect((await title.boundingBox())!.width).toBeGreaterThanOrEqual(300);
      expect(await sideways()).toBe(false);

      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      await expect(type).toBeVisible();
    });

    test('a column shown while the drawer is docked stays a choice: only show=id in the URL, the other columns return at close', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      await expect(page.getByRole('columnheader', { name: 'Type' })).toBeHidden();
      await openColumns(page);
      await page.getByRole('menuitemcheckbox', { name: 'ID' }).click();
      await closeColumns(page);
      await expect(page.getByRole('columnheader', { name: 'ID' })).toBeVisible();

      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      for (const column of ['Type', 'Priority', 'ID']) await expect(page.getByRole('columnheader', { name: column })).toBeVisible();
      const params = new URL(page.url()).searchParams;
      expect(params.getAll('show')).toEqual(['id']);
      expect(params.getAll('hide')).toEqual([]);
    });

    test('selecting another row replaces item and adds no entry', async ({ page, lif, app }) => {
      const { a, b } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      const before = await historyLength(page);

      await app.items.select(/Drawer Bravo/);
      await expect(app.items.drawerTitle('Drawer Bravo')).toBeVisible();
      expect(itemParam(page)).toBe(b);
      expect(await historyLength(page)).toBe(before);
      await expect(app.items.selectedRow()).toContainText('Drawer Bravo');
    });

    test('Escape in a text field does not close the drawer', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      await (await new ItemToolbarPage(page).openSearch()).focus();
      await page.keyboard.press('Escape');
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      expect(itemParam(page)).toBe(a);
    });

    test('the list takes input beside the drawer; view changes keep item, drawer changes keep the view', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

      await (await new ItemToolbarPage(page).openSearch()).fill('Bravo');
      await expect(app.items.row(/Drawer Alpha/)).toHaveCount(0);
      await expect(app.items.row(/Drawer Bravo/)).toBeVisible();
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      expect(itemParam(page)).toBe(a);
      expect(new URL(page.url()).searchParams.get('q')).toBe('Bravo');

      await new ItemToolbarPage(page).sortBy('Title');
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      const sort = () => new URL(page.url()).searchParams.getAll('sort');
      expect(itemParam(page)).toBe(a);
      expect(sort()).toEqual(['title']);

      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      expect(new URL(page.url()).searchParams.get('q')).toBe('Bravo');
      expect(sort()).toEqual(['title']);

      await app.items.select(/Drawer Bravo/);
      await expect(app.items.drawerTitle('Drawer Bravo')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(app.items.drawer()).toBeHidden();
      expect(sort()).toEqual(['title']);
    });

    test('a facet beside the open drawer keeps item; closing keeps the facet', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await lif.create('Drawer Draft', { status: 'draft', type: 'task' });
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

      const find = new ItemToolbarPage(page);
      await find.openField('Status');
      await find.valueBox('draft').click();
      await find.close();
      await expect(app.items.row(/Drawer Draft/)).toHaveCount(0);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      expect(itemParam(page)).toBe(a);
      expect(new URL(page.url()).searchParams.getAll('x.status')).toEqual(['draft']);

      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      expect(new URL(page.url()).searchParams.getAll('x.status')).toEqual(['draft']);
    });

    test('closing keeps the panel in its column: no modal, scrim or remount while it leaves', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      // Counts the mutations that find the panel as a modal edge drawer: a dialog or a scrim in <body>.
      await page.evaluate(() => {
        const root = document.documentElement;
        root.dataset.modal = '0';
        new MutationObserver(() => {
          if (document.querySelector('body > [role="dialog"], body > * > .bg-scrim')) root.dataset.modal = String(Number(root.dataset.modal) + 1);
        }).observe(document.body, { childList: true, subtree: true });
      });
      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      await expect(page.locator('aside[aria-label="Item"]')).toHaveCount(0);
      await expect(page.locator('html')).toHaveAttribute('data-modal', '0');
    });

    test('the drawer is a 28 rem column beside the list', async ({ lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();
      await expect.poll(async () => (await app.items.drawer().boundingBox())?.width).toBe(448);
      const list = (await app.items.table().locator('xpath=..').boundingBox())!;
      const drawer = (await app.items.drawer().boundingBox())!;
      expect(list.x + list.width).toBeLessThanOrEqual(drawer.x);
      expect(list.width).toBeGreaterThan(300);
    });

    test('expand widens the drawer over the list, which leaves the tab order and the tree; expand again restores it', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.drawerTitle('Drawer Alpha')).toBeVisible();

      await page.getByRole('button', { name: 'Expand', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Collapse', exact: true })).toBeVisible();
      await expect.poll(async () => (await app.items.drawer().boundingBox())?.width).toBeGreaterThan(800);
      await expect(app.items.table()).toBeHidden();
      await expect(page.getByRole('row')).toHaveCount(0);
      expect(await page.evaluate(() => !!document.querySelector('tbody tr[tabindex="0"]:not([hidden])') && getComputedStyle(document.querySelector('tbody tr[tabindex="0"]')!).visibility)).toBe('hidden');

      await page.getByRole('button', { name: 'Collapse', exact: true }).click();
      await expect(app.items.table()).toBeVisible();
      await expect.poll(async () => (await app.items.drawer().boundingBox())?.width).toBe(448);
    });

    test('closing while expanded ends the expanded state for the next open', async ({ page, lif, app }) => {
      const { a, b } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await page.getByRole('button', { name: 'Expand', exact: true }).click();
      await expect(app.items.table()).toBeHidden();

      await app.items.closeButton().click();
      await expect(app.items.drawer()).toBeHidden();
      await expect(app.items.table()).toBeVisible();

      await app.items.select(/Drawer Bravo/);
      await expect(app.items.drawerTitle('Drawer Bravo')).toBeVisible();
      expect(itemParam(page)).toBe(b);
      await expect(app.items.table()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Expand', exact: true })).toBeVisible();
    });

    test('a loaded item is the selected row; Escape from the list closes the drawer', async ({ page, lif, app }) => {
      const { a } = await seed(lif);
      await app.goto(`/items?item=${a}`);
      await expect(app.items.selectedRow()).toContainText('Drawer Alpha');
      await app.items.domRow('Drawer Bravo').focus();
      await page.keyboard.press('Escape');
      await expect(app.items.drawer()).toBeHidden();
    });
  });
});
