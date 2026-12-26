import type { Page } from '@playwright/test';
import { test, expect } from './app';

// Stacked item drawers (`/items?item=<id>&item=<id>`): a relation opens the item as a further drawer, the URL holds the stack, Back and
// Escape close the newest drawer, a click on an older step drops everything to its right. The docked layout exists from md up.

const stack = (page: Page) => new URL(page.url()).searchParams.getAll('item');
const historyLength = (page: Page) => page.evaluate(() => history.length);

/** A parent with a child and a grandchild: the path a person dives along. */
async function seed(lif: { create: (title: string, opts?: { type?: string; parent?: string }) => Promise<string> }) {
  const top = await lif.create('Stack Top', { type: 'epic' });
  const kid = await lif.create('Stack Kid', { type: 'feature', parent: top });
  const grandkid = await lif.create('Stack Grandkid', { parent: kid });
  return { top, kid, grandkid };
}

test.describe('stacked drawers', () => {
  test('a relation opens the item as a further drawer: one history entry, the title takes the focus', async ({ page, lif, app }) => {
    const { top, kid } = await seed(lif);
    await app.goto(`/items?item=${top}`);
    const before = await historyLength(page);
    await app.items.relation('Stack Top', 'Stack Kid').click();
    await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
    await expect(app.items.drawerOf('Stack Kid').getByRole('heading', { name: 'Stack Kid' })).toBeFocused();
    expect(stack(page)).toEqual([top, kid]);
    expect(await historyLength(page)).toBe(before + 1);
  });

  test('the title of a relation is a link to the item; Ctrl or Cmd click and the middle button open it in a new tab', async ({ page, lif, app }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk');
    const { top, kid } = await seed(lif);
    await app.goto(`/items?item=${top}`);
    const link = app.items.relation('Stack Top', 'Stack Kid');
    await expect(link).toHaveAttribute('href', new RegExp(`/items\\?item=${kid}$`));
    for (const how of [{ modifiers: ['ControlOrMeta' as const] }, { button: 'middle' as const }]) {
      const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click(how)]);
      await tab.waitForLoadState();
      expect(new URL(tab.url()).searchParams.getAll('item')).toEqual([kid]);
      await tab.close();
      expect(stack(page)).toEqual([top]); // the drawer of this tab stays as it was
    }
  });

  test('Back closes the newest drawer, and a reload restores the stack', async ({ page, lif, app }) => {
    const { top, kid, grandkid } = await seed(lif);
    await app.goto('/items');
    await app.items.select(/Stack Top/);
    await app.items.relation('Stack Top', 'Stack Kid').click();
    await app.items.relation('Stack Kid', 'Stack Grandkid').click();
    await expect(app.items.drawerOf('Stack Grandkid')).toBeVisible();
    expect(stack(page)).toEqual([top, kid, grandkid]);

    await page.reload();
    await expect(app.items.drawerOf('Stack Grandkid')).toBeVisible();
    expect(stack(page)).toEqual([top, kid, grandkid]);

    await page.goBack();
    await expect(app.items.drawerOf('Stack Grandkid')).toBeHidden();
    await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
    expect(stack(page)).toEqual([top, kid]);
    await page.goBack();
    expect(stack(page)).toEqual([top]);
    await page.goBack();
    expect(stack(page)).toEqual([]);
    await expect(app.items.drawer()).toBeHidden();
  });

  test('Escape closes the newest step and the focus goes to the title of the one below', async ({ page, lif, app }) => {
    const { top, kid } = await seed(lif);
    await app.goto(`/items?item=${top}&item=${kid}`);
    await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.items.drawerOf('Stack Kid')).toBeHidden();
    expect(stack(page)).toEqual([top]);
    await expect(app.items.drawerOf('Stack Top').getByRole('heading', { name: 'Stack Top' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(app.items.drawer()).toBeHidden();
    expect(stack(page)).toEqual([]);
  });

  test('the Close button of a drawer closes that drawer and the ones to its right', async ({ page, lif, app }) => {
    const { top, kid, grandkid } = await seed(lif);
    await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
    await app.items.drawerOf('Stack Grandkid').getByRole('button', { name: 'Close' }).click();
    await expect(app.items.drawerOf('Stack Grandkid')).toBeHidden();
    expect(stack(page)).toEqual([top, kid]);
    await expect(app.items.drawerOf('Stack Kid').getByRole('heading', { name: 'Stack Kid' })).toBeFocused();
  });

  test.describe('beside the list', () => {
    test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== 'desk'));

    test('a spine goes back to its step and drops the drawers to its right; Back brings them again', async ({ page, lif, app }) => {
      const { top, kid, grandkid } = await seed(lif);
      await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
      // One window width holds one full drawer: the two older steps are spines, named by their title.
      await expect(app.items.drawerOf('Stack Grandkid')).toBeVisible();
      await expect(app.items.spine('Stack Top')).toBeVisible();
      await expect(app.items.spine('Stack Kid')).toBeVisible();
      await expect(app.items.drawer()).toHaveCount(1);

      await app.items.spine('Stack Top').click();
      await expect(app.items.drawerOf('Stack Top')).toBeVisible();
      await expect(app.items.drawerOf('Stack Grandkid')).toBeHidden();
      await expect(app.items.drawerOf('Stack Top').getByRole('heading', { name: 'Stack Top' })).toBeFocused();
      expect(stack(page)).toEqual([top]);
      await page.goBack();
      expect(stack(page)).toEqual([top, kid, grandkid]);

      // The step next to the newest one is the same as a close of the newest.
      await app.items.spine('Stack Kid').click();
      await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
      expect(stack(page)).toEqual([top, kid]);
    });

    test('a wide window holds two full drawers side by side; a click in the older one drops the one to its right', async ({ page, lif, app }) => {
      const { top, kid, grandkid } = await seed(lif);
      await page.setViewportSize({ width: 1700, height: 900 });
      await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
      const older = app.items.drawerOf('Stack Kid');
      const newer = app.items.drawerOf('Stack Grandkid');
      await expect(newer).toBeVisible();
      await expect(app.items.spine('Stack Top')).toBeVisible();
      const [a, b] = [await older.boundingBox(), await newer.boundingBox()];
      expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
      expect(a!.y).toBeCloseTo(b!.y, 0);

      await older.getByRole('heading', { name: 'Stack Kid' }).click();
      await expect(newer).toBeHidden();
      expect(stack(page)).toEqual([top, kid]);
    });

    test('Close on the first of two full drawers is a new entry: everything closes, Back restores both', async ({ page, lif, app }) => {
      const { top, kid } = await seed(lif);
      await page.setViewportSize({ width: 1700, height: 900 });
      await app.goto(`/items?item=${top}&item=${kid}`);
      await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
      await app.items.drawerOf('Stack Top').getByRole('button', { name: 'Close' }).click();
      await expect(app.items.drawer()).toHaveCount(0);
      expect(stack(page)).toEqual([]);
      await page.goBack();
      await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
      await expect(app.items.drawerOf('Stack Top')).toBeVisible();
      expect(stack(page)).toEqual([top, kid]);
    });

    // The room is the page area (list and side column), so the navigation decides at one window width.
    for (const [nav, full] of [['collapsed', 2], ['expanded', 1]] as const) {
      test(`1440 px with the navigation ${nav}: ${full} full drawer${full > 1 ? 's' : ''} beside a readable list`, async ({ page, lif, app }) => {
        const { top, kid, grandkid } = await seed(lif);
        await page.addInitScript((value) => localStorage.setItem('lif.navigation', value), nav);
        await page.setViewportSize({ width: 1440, height: 900 });
        await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
        await expect(app.items.drawerOf('Stack Grandkid')).toBeVisible();
        await expect(app.items.drawer()).toHaveCount(full);
        const list = (await page.getByRole('grid', { name: 'Items' }).boundingBox())!;
        expect(list.width).toBeGreaterThanOrEqual(22 * 16 - 1);
      });
    }

    test('Escape with two full drawers closes only the newest', async ({ page, lif, app }) => {
      const { top, kid, grandkid } = await seed(lif);
      await page.setViewportSize({ width: 1700, height: 900 });
      await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
      await expect(app.items.drawerOf('Stack Grandkid')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(app.items.drawerOf('Stack Grandkid')).toBeHidden();
      await expect(app.items.drawerOf('Stack Kid')).toBeVisible();
      expect(stack(page)).toEqual([top, kid]);
    });

    test('a relation of an older drawer opens next to it and drops what stood right of it', async ({ page, lif, app }) => {
      const { top, kid, grandkid } = await seed(lif);
      const other = await lif.create('Stack Other', { parent: kid });
      await page.setViewportSize({ width: 1700, height: 900 });
      await app.goto(`/items?item=${top}&item=${kid}&item=${grandkid}`);
      await app.items.relation('Stack Kid', 'Stack Other').click();
      await expect(app.items.drawerOf('Stack Other')).toBeVisible();
      await expect(app.items.drawerOf('Stack Grandkid')).toBeHidden();
      expect(stack(page)).toEqual([top, kid, other]);
    });

    test('expanded: the open item takes the width with the path above its title, each step leads back', async ({ page, lif, app }) => {
      const { top, kid } = await seed(lif);
      await app.goto(`/items?item=${top}&item=${kid}`);
      await app.items.drawerOf('Stack Kid').getByRole('button', { name: 'Expand' }).click();
      await expect(app.items.pathStep('Stack Top')).toBeVisible();
      await expect(app.items.spine('Stack Top')).toBeHidden();
      await app.items.pathStep('Stack Top').click();
      await expect(app.items.drawerOf('Stack Top')).toBeVisible();
      await expect(app.items.drawerOf('Stack Kid')).toBeHidden();
      expect(stack(page)).toEqual([top]);
      // One step: nothing to go back to, the path is gone.
      await expect(page.getByRole('navigation', { name: 'Path' })).toBeHidden();
    });
  });

  test.describe('on a phone', () => {
    test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== 'phone'));

    test('the stack is a bottom sheet with the older steps above it; a line goes back to its step', async ({ page, lif, app }) => {
      const { top, kid } = await seed(lif);
      await app.goto(`/items?item=${top}&item=${kid}`);
      const sheet = app.items.drawerOf('Stack Kid');
      await expect(sheet).toBeVisible();
      const line = app.items.spine('Stack Top');
      await expect(line).toBeVisible();
      const box = (await sheet.boundingBox())!;
      const viewport = page.viewportSize()!;
      expect(box.x).toBe(0);
      expect(box.width).toBe(viewport.width);
      expect(box.y + box.height).toBe(viewport.height);
      // The line is part of the sheet, above its title.
      expect((await line.boundingBox())!.y).toBeLessThan((await sheet.getByRole('heading', { name: 'Stack Kid' }).boundingBox())!.y);

      await line.click();
      await expect(app.items.drawerOf('Stack Top')).toBeVisible();
      expect(stack(page)).toEqual([top]);
      await expect(app.items.spine('Stack Top')).toBeHidden();
    });
  });
});
