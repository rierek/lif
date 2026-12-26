import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import { DESKTOP_REM, SIZES, TABLET_REM } from '../src/lib/breakpoints';
import { DESTINATIONS } from '../src/components/shell/destinations';
import { test, expect } from './app';

const MIN_TOUCH = 44;
/** The first px width of a tablet and of a desktop. */
const TABLET = TABLET_REM * 16;
const DESKTOP = DESKTOP_REM * 16;
/** The phone has its bottom bar only while there is more than one place to go to. */
const PHONE_NAVIGATION = DESTINATIONS.length > 1 ? 'bottomBar' : null;

test.describe('shell layout', () => {
  test('expanded sidebar from 1024 px, collapsed sidebar from 768 px, bottom navigation (with more than one place) below it, one at a time', async ({ page, app }) => {
    await app.goto('/items');
    for (const [width, shown] of [
      [DESKTOP, 'sidebar'],
      [DESKTOP - 1, 'collapsedSidebar'],
      [TABLET, 'collapsedSidebar'],
      [TABLET - 1, PHONE_NAVIGATION],
      [1280, 'sidebar'],
      [390, PHONE_NAVIGATION]
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      if (shown) await expect(app.shell[shown]()).toBeVisible();
      for (const other of (['sidebar', 'collapsedSidebar', 'bottomBar'] as const).filter((n) => n !== shown)) await expect(app.shell[other]()).toHaveCount(0);
      await expect(app.shell.navigation()).toHaveCount(shown ? 1 : 0);
    }
  });

  test('the items table fills the main area down to the window bottom', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'desk width only');
    lif.writeItems(300);
    await lif.waitCount(300);
    for (const height of [1000, 1400]) {
      await page.setViewportSize({ width: 1600, height });
      await app.goto('/items');
      await expect(app.items.table()).toBeVisible();
      const main = await page.locator('main').boundingBox();
      const table = await app.items.table().boundingBox();
      // The shell pads the main area by 16 px a side; nothing else may narrow the table.
      expect(table!.width).toBeGreaterThanOrEqual(main!.width - 32 - 1);
      // The scroll box (the grid's parent) ends at the main padding, and the page itself does not scroll.
      const box = await page.locator('[role=grid]').locator('..').boundingBox();
      expect(box!.y + box!.height).toBeGreaterThanOrEqual(height - 32);
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
      // Virtual rows stay bounded however tall the box is.
      expect(await page.locator('[role=grid] tbody tr').count()).toBeLessThan(80);
    }
  });

  test('lists only the destinations that exist in the build', async ({ app }, testInfo) => {
    await app.goto('/items');
    // A phone shows no navigation while there is one place only.
    expect(await app.shell.navLinkNames()).toEqual(testInfo.project.name === 'phone' && !PHONE_NAVIGATION ? [] : ['Start', 'Items', 'Archive', 'Problems', 'Trash']);
    // Every link of the navigation leads to a route that renders.
    for (const href of await app.shell.navigation().getByRole('link').evaluateAll((as) => as.map((a) => a.getAttribute('href')!))) {
      const res = await app.page.request.get(new URL(href, app.url('/')).href);
      expect(res.status()).toBeLessThan(400);
    }
  });

  test('touch targets of the shell are at least 44 px at phone width', async ({ page, app }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await app.goto('/items');
    const targets = [
      ...(await app.shell.navigation().getByRole('link').all()),
      app.theme.settings()
    ];
    expect(targets.length).toBeGreaterThanOrEqual(1);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      const name = (await target.textContent()) ?? '';
      expect(box.width, name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box.height, name).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });
});

test.describe('collapsible navigation', () => {
  test('a desktop starts expanded; collapsed it shows glyphs only, gives the page the width and keeps the choice over a reload', async ({ page, app }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await app.goto('/items');
    await expect(app.shell.sidebar()).toBeVisible();
    const wide = (await page.locator('main').boundingBox())!.width;
    await app.shell.collapse().click();
    await expect(app.shell.collapsedSidebar()).toBeVisible();
    await expect(app.shell.sidebar()).toHaveCount(0);
    await expect(app.shell.expand()).toBeFocused();
    // The width change is a short transition: the page takes the freed width when it ends.
    await expect.poll(async () => (await page.locator('main').boundingBox())!.width).toBeGreaterThan(wide + 100);
    await page.reload();
    await expect(app.shell.collapsedSidebar()).toBeVisible();
    await app.shell.expand().click();
    await expect(app.shell.sidebar()).toBeVisible();
    await page.reload();
    await expect(app.shell.sidebar()).toBeVisible();
  });

  test('a tablet starts collapsed; the choice then holds at every width but a phone', async ({ page, app }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await app.goto('/items');
    await expect(app.shell.collapsedSidebar()).toBeVisible();
    await app.shell.expand().click();
    await expect(app.shell.sidebar()).toBeVisible();
    await page.reload();
    await expect(app.shell.sidebar()).toBeVisible();
    await app.shell.collapse().click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(app.shell.collapsedSidebar()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(app.shell.bottomBar()).toHaveCount(PHONE_NAVIGATION ? 1 : 0);
    await expect(app.shell.collapsedSidebar()).toHaveCount(0);
  });
});

test.describe('touch desktop', () => {
  test.use({ viewport: { width: DESKTOP, height: 768 }, hasTouch: true });

  test('the sidebar, its toggle and the app settings are touch targets of at least 44 px', async ({ page, app }) => {
    await app.goto('/items');
    await expect(app.shell.sidebar()).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const targets = [
      ...(await app.shell.navigation().getByRole('link').all()),
      app.shell.collapse(),
      app.theme.settings()
    ];
    expect(targets.length).toBeGreaterThanOrEqual(3);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      const name = (await target.textContent()) ?? '';
      expect(box.width, name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box.height, name).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });
});

test.describe('touch tablet', () => {
  test.use({ viewport: SIZES.tablet, hasTouch: true });

  test('the collapsed sidebar, its toggle and the app settings are touch targets of at least 44 px', async ({ page, app }) => {
    await app.goto('/items');
    await expect(app.shell.collapsedSidebar()).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const targets = [
      ...(await app.shell.navigation().getByRole('link').all()),
      app.shell.expand(),
      app.theme.settings()
    ];
    expect(targets.length).toBeGreaterThanOrEqual(3);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      const name = (await target.textContent()) ?? '';
      expect(box.width, name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box.height, name).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });

  // Safari takes a part of the 393 px of a phone in landscape for its own bars.
  for (const height of [SIZES.phone.width, 340]) {
    test(`in a window ${height} px high every entry of the navigation column takes a tap`, async ({ page, lif, app }) => {
      writeFileSync(join(lif.lifPath, 'views.yml'), 'views:\n  - id: mine\n    name: "Mine"\n    query: "status:todo"\n');
      await page.setViewportSize({ width: SIZES.phone.height, height });
      await app.goto('/items');
      const column = app.shell.collapsedSidebar();
      await expect(column.getByRole('button', { name: /views/i })).toBeAttached();
      const entries = await column.locator('a, button').all();
      expect(entries.length).toBeGreaterThanOrEqual(8);
      // A trial click scrolls to the entry and fails while something else lies over it.
      for (const entry of entries) await entry.click({ trial: true, timeout: 5000 });
    });
  }
});

test.describe('touch targets of rows and links', () => {
  test.use({ viewport: SIZES.phone, hasTouch: true });

  test('menu rows, "Cancel" of a picker, the actions of an empty row and the parent link are 44 px high to a finger', async ({ page, lif, app }) => {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Stored', { type: 'epic', status: 'in-progress', parent: line });
    await lif.create('Old One', { status: 'completed', parent: epic });
    lif.run(['archive']);
    await lif.create('Elsewhere', { extra: { sprint: '1', area: 'ui' } });
    const high = async (target: Locator) => {
      await expect(target.first()).toBeVisible();
      for (const each of await target.all()) await expect.poll(async () => (await each.boundingBox())!.height, await each.textContent() ?? '').toBeGreaterThanOrEqual(MIN_TOUCH);
    };

    await app.goto('/items?view=roadmap&progress=0');
    const note = page.getByTestId('roadmap-note').filter({ hasText: 'in the archive' });
    const show = note.getByRole('button', { name: 'Show them' });
    const child = note.getByRole('button', { name: 'New child' });
    await high(show);
    await high(child);
    const [left, right] = [(await show.boundingBox())!, (await child.boundingBox())!];
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);

    await app.goto(`/items?item=${epic}`);
    await high(page.getByTestId('parent').getByRole('link'));
    await app.edit.pencil().click();
    await app.edit.changeParent().click();
    // The first "Cancel" of the form is the picker's; the last is the foot's.
    const cancel = app.edit.form().getByRole('button', { name: 'Cancel' });
    await expect(cancel).toHaveCount(2);
    await expect.poll(async () => (await cancel.first().boundingBox())!.height).toBeGreaterThanOrEqual(MIN_TOUCH);
    await cancel.first().click();
    await app.edit.form().getByRole('button', { name: 'Insert', exact: true }).click();
    await high(page.getByRole('menuitem'));
    await page.keyboard.press('Escape');
    await app.edit.form().getByRole('button', { name: 'Add key', exact: true }).click();
    await high(page.getByRole('option'));
  });
});

test.describe('system Back', () => {
  test('closes the detail and shows the list at the same scroll position', async ({ page, lif, app }) => {
    for (let i = 0; i < 40; i++) await lif.create(`Scroll ${String(i).padStart(2, '0')}`, { status: 'todo', type: 'task' });
    await app.goto('/items');
    await expect(app.items.domRow('Scroll 00')).toBeVisible();

    // The table scrolls inside itself (virtual rows): 40 items are more than its view holds.
    const scroller = app.items.table().locator('xpath=..');
    const scrolled = await scroller.evaluate((el) => {
      el.scrollTop = 400;
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(100);
    // The scroll event of the script's own scroll reaches the virtual list with the next frame: let it, as a person's scroll would have.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

    // Open the row under the pointer (the middle of the table's view), not a row the click would scroll into view.
    const box = (await scroller.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/items\?item=[^&]+$/);
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(app.url('/items'));
    await expect(page.getByRole('dialog')).toBeHidden();
    // The scroll offset of an element is rounded by the layout: an offset may read back one pixel off.
    await expect.poll(() => scroller.evaluate((el, was) => Math.abs(el.scrollTop - was), scrolled)).toBeLessThanOrEqual(1);
  });

  test('closing the drawer with Escape returns to the list without growing the history', async ({ page, lif, app }) => {
    const id = await lif.create('Escape Me', { status: 'todo', type: 'task' });
    await app.goto(`/items?item=${id}`);
    await expect(app.items.drawerTitle('Escape Me')).toBeVisible();
    const before = await page.evaluate(() => history.length);

    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(app.url('/items'));
    expect(await page.evaluate(() => history.length)).toBe(before);
  });
});
