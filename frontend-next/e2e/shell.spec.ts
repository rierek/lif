import { test, expect } from './app';

const MIN_TOUCH = 44;
/** The desk layout starts at this width. */
const BREAKPOINT = 768;

test.describe('shell layout', () => {
  test('sidebar from 768 px, bottom navigation below it, never both', async ({ page, app }) => {
    await app.goto('/items');
    for (const [width, desk] of [
      [BREAKPOINT, true],
      [BREAKPOINT - 1, false],
      [1280, true],
      [390, false]
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      if (desk) {
        await expect(app.shell.sidebar()).toBeVisible();
        await expect(app.shell.bottomBar()).toBeHidden();
      } else {
        await expect(app.shell.bottomBar()).toBeVisible();
        await expect(app.shell.sidebar()).toBeHidden();
      }
      // Exactly one navigation is on screen at any width.
      await expect(app.shell.navigation()).toHaveCount(1);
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

  test('lists only the destinations that exist in the build', async ({ app }) => {
    await app.goto('/items');
    expect(await app.shell.navLinkNames()).toEqual(['Items']);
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
      ...(await app.theme.group().locator('label').all())
    ];
    expect(targets.length).toBeGreaterThanOrEqual(4);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      const name = (await target.textContent()) ?? '';
      expect(box.width, name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box.height, name).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
  });
});

test.describe('touch tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

  test('the sidebar and its theme control are touch targets of at least 44 px', async ({ page, app }) => {
    await app.goto('/items');
    await expect(app.shell.sidebar()).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    const targets = [
      ...(await app.shell.navigation().getByRole('link').all()),
      ...(await app.theme.group().locator('label').all())
    ];
    expect(targets.length).toBeGreaterThanOrEqual(4);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      const name = (await target.textContent()) ?? '';
      expect(box.width, name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box.height, name).toBeGreaterThanOrEqual(MIN_TOUCH);
    }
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

    // Open the row under the pointer (the middle of the table's view), not a row the click would scroll into view.
    const box = (await scroller.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/items\/[^/]+$/);
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(app.url('/items'));
    await expect(page.getByRole('dialog')).toBeHidden();
    // The scroll offset of an element is rounded by the layout: an offset may read back one pixel off.
    await expect.poll(() => scroller.evaluate((el, was) => Math.abs(el.scrollTop - was), scrolled)).toBeLessThanOrEqual(1);
  });

  test('after a deep link shows the list, not the page before', async ({ page, lif, app }) => {
    const id = await lif.create('Deep Back', { status: 'todo', type: 'task' });
    await page.goto('about:blank');
    await app.goto(`/items/${id}`);
    await expect(app.items.drawerTitle('Deep Back')).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(app.url('/items'));
    await expect(app.items.domRow('Deep Back')).toBeVisible();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('after a deep link to the detail pane steps through the item to the list', async ({ page, lif, app }) => {
    const id = await lif.create('Deep Pane', { status: 'todo', type: 'task' });
    await page.goto('about:blank');
    await app.goto(`/items/${id}/details`);
    await expect(app.items.details()).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(app.url(`/items/${id}`));
    await page.goBack();
    await expect(page).toHaveURL(app.url('/items'));
  });

  test('closing the drawer with Escape returns to the list without growing the history', async ({ page, lif, app }) => {
    const id = await lif.create('Escape Me', { status: 'todo', type: 'task' });
    await app.goto(`/items/${id}`);
    await expect(app.items.drawerTitle('Escape Me')).toBeVisible();
    const before = await page.evaluate(() => history.length);

    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(app.url('/items'));
    expect(await page.evaluate(() => history.length)).toBe(before);
  });
});
