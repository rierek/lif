import type { Locator, Page } from '@playwright/test';
import { test, expect } from './app';
import type { LifCLI } from './fixtures';
import { viewButton, type App } from './pages';

// The Roadmap's empty rows, its folds and the way in from an item (beans-216b): criteria 21 to 24 of the build contract.

const note = (page: Page, text: string) => page.getByTestId('roadmap-note').filter({ hasText: text });
const focusedRow = (page: Page) => page.locator('[role="treegrid"] [role="row"]:focus');
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

async function expandAll(page: Page) {
  await page.getByRole('button', { name: /^View: / }).click();
  await page.getByRole('menuitem', { name: 'Expand all' }).click();
}

/** Four levels, a blocked task with a long title among the leaves and a feature whose work is all done. */
async function deepTree(lif: LifCLI) {
  const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  const epic = await lif.create('Epic Now', { type: 'epic', status: 'in-progress', parent: line });
  const feature = await lif.create('Feature Now', { type: 'feature', status: 'in-progress', parent: epic });
  const blocked = 'A blocked task with a title longer than a phone';
  const waiting = await lif.create(blocked, { status: 'todo', parent: feature });
  const blocker = await lif.create('Task open', { status: 'todo', parent: feature });
  lif.run(['update', waiting, '--blocked-by', blocker]);
  const stored = await lif.create('Feature Stored', { type: 'feature', status: 'in-progress', parent: epic });
  await lif.create('Old One', { status: 'completed', parent: stored });
  lif.run(['archive']);
  return { blocked };
}
const actionsOf = (page: Page, title: string) => page.getByRole('button', { name: `Actions for ${title}` }).first();

/** A line with two open epics of the same length of title: one holds two finished tasks, then archived; the other nothing. */
async function emptyEpics(lif: LifCLI) {
  const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  const stored = await lif.create('Epic Stored', { type: 'epic', status: 'in-progress', parent: line });
  await lif.create('Old One', { status: 'completed', parent: stored });
  await lif.create('Old Two', { status: 'completed', parent: stored });
  lif.run(['archive']);
  await lif.create('Epic Vacant', { type: 'epic', status: 'todo', parent: line });
  await lif.create('Epic Finished', { type: 'epic', status: 'completed', parent: line });
  return { stored };
}

test.describe('an open element without rows', () => {
  test('says the true reason, also with Progress off, and offers Show them and New child where they fit', async ({ lif, app, page }) => {
    const { stored } = await emptyEpics(lif);
    await app.goto('/items?view=roadmap&progress=0');
    await expect(note(page, 'All 2 items are in the archive.')).toBeVisible();
    for (const name of ['Epic Vacant', 'Epic Finished']) await app.roadmap.grid().getByRole('button', { name: `Expand ${name}` }).click();
    await expect(note(page, 'No items here')).toHaveCount(2);
    // The finished one takes no child and holds nothing to show.
    await expect(note(page, 'No items here').getByRole('button', { name: 'New child' })).toHaveCount(1);
    await expect(note(page, 'No items here').getByRole('button', { name: 'Show them' })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('lif create');

    // The keyboard: from the element down to its row, Tab reaches both buttons, Enter on the row presses the first.
    await app.roadmap.row('Epic Stored').focus();
    await page.keyboard.press('ArrowDown');
    const row = note(page, 'in the archive');
    await expect(row).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(row.getByRole('button', { name: 'Show them' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(row.getByRole('button', { name: 'New child' })).toBeFocused();
    await row.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(new RegExp(`/archive\\?.*scope=${stored}`));
    await expect(page.getByTestId('scope')).toContainText('Epic Stored');
    await expect(app.items.domRow('Old One')).toBeVisible();
    await expect(app.items.domRow('Old Two')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('tbody tr:focus')).toHaveCount(1);
    await page.goBack();
    await expect(app.roadmap.grid()).toBeVisible();

    await note(page, 'in the archive').getByRole('button', { name: 'New child' }).click();
    await expect(app.items.drawer().getByRole('form', { name: 'New child' })).toContainText('Epic Stored');
  });

  test('New child is off with the reason while the server is gone', async ({ lif, app, page }) => {
    await emptyEpics(lif);
    await app.goto('/items?view=roadmap');
    const child = note(page, 'in the archive').getByRole('button', { name: 'New child' });
    await expect(child).toBeEnabled();
    await lif.stopServer();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'stale');
    await expect(child).toBeDisabled();
    await expect(child).toHaveAttribute('title', /paused/);
  });

  test('a project without items offers the first line, whose form starts with that type', async ({ app, page }) => {
    await app.goto('/items?view=roadmap');
    const empty = page.getByTestId('roadmap-empty');
    await expect(empty.getByRole('heading', { name: 'No milestones yet' })).toBeVisible();
    await expect(empty).toContainText('Create a milestone, then add work under it.');
    await expect(page.locator('main')).not.toContainText('lif create');
    await empty.getByRole('button', { name: 'New milestone' }).click();
    await expect(app.items.drawer().getByRole('form', { name: 'New item' })).toBeVisible();
    await expect(app.edit.menuButton('Type')).toHaveAccessibleName('Type: milestone');
  });

  test('a Roadmap whose milestones are all archived offers the way to the Archive', async ({ lif, app, page }) => {
    await lif.create('Line Old', { type: 'milestone', status: 'completed' });
    lif.run(['archive']);
    await app.goto('/items?view=roadmap');
    await page.getByTestId('roadmap-archived').getByRole('button', { name: 'Go to Archive' }).click();
    await expect(page).toHaveURL(/\/archive$/);
    await expect(page.locator('tbody tr:focus')).toContainText('Line Old');
  });

  test('under a scope on a done line with Hide done, only that line is called done', async ({ lif, app, page }) => {
    const done = await lif.create('Line Old', { type: 'milestone', status: 'completed' });
    await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    await app.goto(`/items?view=roadmap&hidedone=1&scope=${done}`);
    const empty = page.getByTestId('roadmap-done');
    await expect(empty).toContainText('“Line Old” is done, and done items are hidden.');
    await expect(empty).not.toContainText('all work is done');
    await empty.getByRole('button', { name: 'Show done items' }).click();
    await expect(app.roadmap.row('Line Old')).toBeVisible();
  });

  test('under a scope on a done element below an open line with Hide done, the element is called done', async ({ lif, app, page }) => {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Over', { type: 'epic', status: 'completed', parent: line });
    await lif.create('Task Open', { status: 'todo', parent: line });
    await app.goto(`/items?view=roadmap&hidedone=1&scope=${epic}`);
    await expect(page.getByTestId('roadmap-done')).toContainText('“Epic Over” is done, and done items are hidden.');
    await page.getByTestId('roadmap-done').getByRole('button', { name: 'Show done items' }).click();
    await expect(app.roadmap.row('Epic Over')).toBeVisible();
  });

  test('when another program deletes the focused row, the focus goes to the row above it that takes the tab stop', async ({ lif, app, page }) => {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Now', { type: 'epic', status: 'in-progress', parent: line });
    await lif.create('Task Stays', { status: 'in-progress', parent: epic });
    const gone = await lif.create('Task Goes', { status: 'todo', parent: epic });
    const other = await lif.create('Task Also', { status: 'todo', parent: epic });
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Task Goes').focus();
    lif.run(['delete', gone, '--force']);
    await expect(app.roadmap.row('Task Goes')).toHaveCount(0);
    await expect(app.roadmap.row('Epic Now')).toBeFocused();

    // A focus outside the tree stays where it is.
    await app.roadmap.row('Task Also').focus();
    await viewButton(page).focus();
    lif.run(['delete', other, '--force']);
    await expect(app.roadmap.row('Task Also')).toHaveCount(0);
    await expect(viewButton(page)).toBeFocused();
  });

  test('the Problems page without findings says so without a command', async ({ app, page }) => {
    await app.goto('/problems');
    await expect(page.getByText('Nothing is wrong with the items and their links.')).toBeVisible();
  });
});

test.describe('folding', () => {
  async function deep(lif: LifCLI) {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Later', { type: 'epic', status: 'todo', parent: line });
    const feature = await lif.create('Feature Deep', { type: 'feature', status: 'todo', parent: epic });
    await lif.create('Task Deepest', { status: 'todo', parent: feature });
    return { epic };
  }

  test('Expand all and Collapse all of the view menu fold the tree and leave the focus on a visible row', async ({ lif, app, page }) => {
    await deep(lif);
    await app.goto('/items?view=roadmap');
    await expect(app.roadmap.row('Task Deepest')).toHaveCount(0);

    // With the pointer; the menu is opened twice.
    await viewButton(page).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await viewButton(page).click();
    await entry(page, 'Expand all').click();
    await expect(app.roadmap.row('Task Deepest')).toBeVisible();
    await expect(focusedRow(page)).toHaveCount(1);

    // From a deep row: it goes, and the nearest row that stays takes the focus.
    await app.roadmap.row('Task Deepest').focus();
    await viewButton(page).click();
    await entry(page, 'Collapse all').click();
    await expect(app.roadmap.row('Epic Later')).toHaveCount(0);
    await expect(app.roadmap.row('Line Now')).toBeFocused();

    // With the keyboard, and a key right after the pick.
    await viewButton(page).focus();
    await page.keyboard.press('Enter');
    await entry(page, 'Expand all').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(app.roadmap.row('Task Deepest')).toBeVisible();
    await expect(focusedRow(page)).toHaveCount(1);
    await page.keyboard.press('End');
    await expect(app.roadmap.row('Task Deepest')).toBeFocused();
  });

  test('while a search decides what is open, Expand all and Collapse all are off with the reason', async ({ lif, app, page }) => {
    await deep(lif);
    await app.goto('/items?view=roadmap&q=Deepest');
    await expect(app.roadmap.row('Task Deepest')).toBeVisible();
    await viewButton(page).click();
    for (const name of ['Expand all', 'Collapse all']) {
      await expect(page.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByRole('menuitem', { name })).toHaveAccessibleDescription('The filter decides what is open.');
    }
  });

  test('under a scope alone the tree folds as without one', async ({ lif, app, page }) => {
    const { epic } = await deep(lif);
    await app.goto(`/items?view=roadmap&scope=${epic}`);
    await expect(app.roadmap.row('Epic Later')).toHaveAttribute('aria-expanded', 'true');
    await app.roadmap.grid().getByRole('button', { name: 'Collapse Epic Later' }).click();
    await expect(app.roadmap.row('Feature Deep')).toHaveCount(0);
    await app.roadmap.grid().getByRole('button', { name: 'Expand Epic Later' }).click();
    await expect(app.roadmap.row('Feature Deep')).toBeVisible();
  });
});

test.describe('Show in Roadmap', () => {
  /** A finished task in a done run, far down, under an epic that starts folded; a second line below it. */
  async function far(lif: LifCLI) {
    const first = await lif.create('A Line', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Far', { type: 'epic', status: 'todo', parent: first });
    for (let i = 10; i < 26; i++) await lif.create(`Open ${i}`, { status: 'todo', parent: epic });
    await lif.create('Done Alpha', { status: 'completed', parent: epic });
    const done = await lif.create('Done Beta', { status: 'completed', parent: epic });
    const second = await lif.create('B Line', { type: 'milestone', status: 'in-progress' });
    for (let i = 10; i < 30; i++) await lif.create(`Later ${i}`, { status: 'todo', parent: second });
    return { done, epic, second, open: (await lif.graphql<{ items: { id: string }[] }>('{ items(filter: { search: "\\"Open 10\\"" }) { id } }'))!.items[0]!.id };
  }

  async function shown(page: Page, app: App, title: string) {
    const row = app.roadmap.row(title);
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute('aria-current', 'true');
    const height = page.viewportSize()!.height;
    await expect.poll(async () => (await row.boundingBox())!.y / height).toBeGreaterThan(0.18);
    expect((await row.boundingBox())!.y / height, title).toBeLessThan(0.34);
    return row;
  }

  test('from a row of the List: unfolded, a quarter down, focused and washed, with Hide done off; Back returns', async ({ lif, app, page }) => {
    await far(lif);
    await app.goto('/items?hidedone=1&q=Done');
    await app.items.rowMenu('Done Beta').click();
    await app.items.closeMenu();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await app.items.rowMenu('Done Beta').click();
    await entry(page, 'Show in Roadmap').click();

    const row = await shown(page, app, 'Done Beta');
    const url = new URL(page.url());
    expect([url.searchParams.get('view'), url.searchParams.has('hidedone'), url.searchParams.has('q')]).toEqual(['roadmap', false, false]);
    // The wash goes with the next key; the cursor moves from the row.
    await page.keyboard.press('ArrowUp');
    await expect(row).not.toHaveAttribute('aria-current', 'true');
    await expect(app.roadmap.row('Done Alpha')).toBeFocused();

    await page.goBack();
    await expect(app.items.table()).toBeVisible();
    expect(new URL(page.url()).searchParams.get('q')).toBe('Done');
  });

  test('from the drawer, also a second time in the Roadmap itself; the drawer closes', async ({ lif, app, page }) => {
    const { done } = await far(lif);
    await app.goto(`/items?item=${done}`);
    for (let time = 0; time < 2; time++) {
      await app.items.drawerMenu().click();
      await entry(page, 'Show in Roadmap').click();
      await expect(app.items.drawer()).toHaveCount(0);
      const row = await shown(page, app, 'Done Beta').catch((error: Error) => Promise.reject(new Error(`time ${time}: ${error.message}`)));
      // Folded away again, then asked for once more from the drawer.
      await page.keyboard.press('Home');
      await expect(row).not.toBeFocused();
      if (time === 0) {
        await app.roadmap.grid().getByRole('button', { name: 'Collapse A Line' }).click();
        await app.goto(page.url().replace(/^.*?\/lif/, '') + `&item=${done}`);
      }
    }
  });

  for (const [narrowing, query, title] of [
    ['a scope that leaves the item out', (ids: { second: string }) => `scope=${ids.second}`, 'Done Beta'],
    ['a search the item does not match', () => 'q=Later', 'Done Beta'],
    ['Hide done on a done item', () => 'hidedone=1', 'Done Beta'],
    ['a status filter the item does not pass', () => 'f.status=in-progress', 'Open 10']
  ] as const) {
    test(`from the drawer of a Roadmap narrowed by ${narrowing}`, async ({ lif, app, page }) => {
      const ids = await far(lif);
      await app.goto(`/items?view=roadmap&${query(ids)}&item=${title === 'Open 10' ? ids.open : ids.done}`);
      await app.items.drawerMenu().click();
      await entry(page, 'Show in Roadmap').click();
      await expect(app.items.drawer()).toHaveCount(0);
      await shown(page, app, title);
    });
  }

  test('the found row wears the focus ring also after a click, until the next press', async ({ lif, app, page }) => {
    const { done } = await far(lif);
    await app.goto(`/items?view=roadmap&item=${done}`);
    await app.items.drawerMenu().click();
    await entry(page, 'Show in Roadmap').click();
    const row = app.roadmap.row('Done Beta');
    await expect(row).toBeFocused();
    await expect(row).toHaveCSS('outline-style', 'solid');
    await expect(row).toHaveCSS('outline-width', '2px');
    await page.mouse.click(400, 2);
    await expect(row).toHaveCSS('outline-style', 'none');
  });

  test('a fold made afterwards stays after a drawer was opened and closed', async ({ lif, app, page }) => {
    const { open } = await far(lif);
    await app.goto(`/items?view=roadmap&item=${open}`);
    await app.items.drawerMenu().click();
    await entry(page, 'Show in Roadmap').click();
    await shown(page, app, 'Open 10');
    const epic = app.roadmap.row('Epic Far');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(epic).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(app.items.drawer()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(app.items.drawer()).toHaveCount(0);
    await expect(epic).toBeFocused();
    await expect(epic).toHaveAttribute('aria-expanded', 'false');
  });

  test('from the palette, found by name, with the keyboard', async ({ lif, app, page }) => {
    const { done } = await far(lif);
    await app.goto(`/items?item=${done}`);
    await expect(app.items.drawer()).toBeVisible();
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox').fill('Show in Roadmap');
    await expect(page.getByRole('option', { name: /Show in Roadmap/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Shift');
    await expect(app.items.drawer()).toHaveCount(0);
    await expect(app.roadmap.row('Done Beta')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(app.roadmap.row('Done Alpha')).toBeFocused();
  });

  test('from a Board card and a Start row; a Roadmap row has no such entry', async ({ lif, app, page }) => {
    const line = await lif.create('A Line', { type: 'milestone', status: 'in-progress' });
    await lif.create('Ready Task', { status: 'todo', parent: line });
    for (const from of ['/items?view=board', '/start']) {
      await app.goto(from);
      await page.getByText('Ready Task').first().hover();
      await actionsOf(page, 'Ready Task').click();
      await entry(page, 'Show in Roadmap').click();
      await expect(app.roadmap.row('Ready Task')).toBeFocused();
      await page.goBack();
      await expect(app.roadmap.grid()).toHaveCount(0);
    }
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Ready Task').hover();
    await actionsOf(page, 'Ready Task').click();
    await expect(entry(page, 'Show waves').or(entry(page, 'Edit'))).not.toHaveCount(0);
    await expect(entry(page, 'Show in Roadmap')).toHaveCount(0);
  });

  test.describe('a type the Roadmap hides', () => {
    test.use({ lifConfigExtra: 'types:\n  - name: epic\n    roadmap: false\n' });

    test('has the entry off with the reason', async ({ lif, app, page }) => {
      await lif.create('Hidden Epic', { type: 'epic', status: 'todo' });
      await app.goto('/items');
      await app.items.rowMenu('Hidden Epic').click();
      await expect(page.getByRole('menuitem', { name: 'Show in Roadmap' })).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByRole('menuitem', { name: 'Show in Roadmap' })).toHaveAccessibleDescription('The Roadmap does not show items of this type.');
    });

    test('an element whose only items are of that type says so, not that it has none', async ({ lif, app, page }) => {
      const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
      await lif.create('Hidden Epic', { type: 'epic', status: 'todo', parent: line });
      await app.goto('/items?view=roadmap');
      await expect(note(page, 'The Roadmap does not show the type of its items.')).toBeVisible();
      await expect(note(page, 'No items here')).toHaveCount(0);
    });
  });
});

test.describe('the Roadmap code that loads for the first time', () => {
  for (const from of ['/items', '/items?view=board']) {
    test(`after "Show as roadmap" from ${from} the focus is in the tree`, async ({ lif, app, page }) => {
      const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
      await lif.create('Task Open', { status: 'todo', parent: line });
      await page.route('**/assets/roadmap-view-*.js', async (route) => {
        await page.waitForTimeout(1500);
        await route.continue();
      });
      await app.goto(from);
      await expect(page.getByText('Task Open')).toBeVisible();
      await page.keyboard.press('ControlOrMeta+k');
      await page.getByRole('combobox').fill('Show as roadmap');
      await page.keyboard.press('Enter');
      await expect(app.roadmap.row('Line Now')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(app.roadmap.row('Task Open')).toBeFocused();
    });
  }
});

test('on a phone the arrow keys never leave the focused row under the bottom bar', async ({ lif, app, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  for (let i = 10; i < 40; i++) await lif.create(`Task ${i}`, { status: 'todo', parent: line });
  await app.goto('/items?view=roadmap');
  await app.roadmap.row('Line Now').focus();
  for (let step = 0; step < 45; step++) {
    await page.keyboard.press(step < 30 ? 'ArrowDown' : 'ArrowUp');
    // The row is on top at its lower edge: nothing lies over it.
    const free = await page.evaluate(() => {
      const row = document.activeElement!;
      const box = row.getBoundingClientRect();
      return row.contains(document.elementFromPoint(box.left + 60, box.bottom - 2));
    });
    expect(free, `step ${step}`).toBe(true);
  }
});

test.describe('widths', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'the desk window at several widths');
  });

  test('the word heads stand only where the title keeps 200 px; nothing scrolls sideways, also beside the drawer', async ({ lif, app, page }) => {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    await lif.create('Epic Now', { type: 'epic', status: 'in-progress', parent: line });
    for (const width of [820, 860, 1060, 1280]) {
      for (const drawer of [false, true]) {
        await page.setViewportSize({ width, height: 800 });
        await app.goto('/items?view=roadmap');
        await app.roadmap.row('Line Now').waitFor();
        if (drawer) {
          await app.roadmap.row('Epic Now').click();
          await expect(app.items.drawer()).toBeVisible();
        }
        const measure = () =>
          app.roadmap.grid().evaluate((grid) => {
            const word = [...grid.querySelectorAll<HTMLElement>('[role="columnheader"] span.truncate')].find((el) => el.textContent === 'Status')!;
            const title = grid.querySelector<HTMLElement>('[role="row"][data-key] [role="gridcell"].flex-1')!;
            return {
              wide: word.getBoundingClientRect().width > 1,
              title: title.getBoundingClientRect().width,
              sideways: Math.max(grid.scrollWidth - grid.clientWidth, document.documentElement.scrollWidth - innerWidth)
            };
          });
        await expect.poll(async () => (await measure()).sideways, `${width} ${drawer}`).toBeLessThanOrEqual(0);
        const { wide, title } = await measure();
        if (wide) expect(title, `${width} ${drawer}`).toBeGreaterThanOrEqual(200);
        // Without the drawer the widest window has the word heads, the three narrower ones the glyphs.
        if (!drawer) expect(wide, `${width}`).toBe(width === 1280);
      }
    }
  });

  test('beside the drawer the title two levels deep keeps its room and the status stays; no sideways scroll and no cut text', async ({ lif, app, page }) => {
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const epic = await lif.create('Epic Now', { type: 'epic', status: 'in-progress', parent: line });
    await lif.create('A task with a title far too long for any narrow column of the tree', { status: 'todo', parent: epic });
    const stored = await lif.create('Feature Stored', { type: 'feature', status: 'in-progress', parent: epic });
    await lif.create('Old One', { status: 'completed', parent: stored });
    await lif.create('Old Two', { status: 'completed', parent: stored });
    lif.run(['archive']);
    await app.goto('/items?view=roadmap');
    await app.roadmap.row('Feature Stored').getByRole('button', { name: 'Expand Feature Stored' }).click();
    await expect(note(page, 'in the archive')).toBeVisible();
    const measure = () =>
      app.roadmap.grid().evaluate((grid) => {
        // Every row two levels deep, among them one with the "all done" mark.
        const deep = [...grid.querySelectorAll<HTMLElement>('[role="row"][aria-level="3"] [role="gridcell"].flex-1')];
        const cut = [...grid.querySelectorAll<HTMLElement>('[data-testid="roadmap-note"] *')].filter((el) => el.childElementCount === 0 && el.textContent !== '');
        const rows = grid.getBoundingClientRect();
        const status = [...grid.querySelectorAll<HTMLElement>('[role="row"][aria-level="3"] [data-slot="status-name"]')];
        return {
          title: Math.min(...deep.map((cell) => cell.getBoundingClientRect().width)),
          status: status.length === deep.length ? Math.min(...status.map((name) => name.closest('[role="gridcell"]')!.getBoundingClientRect().width)) : 0,
          sideways: Math.max(grid.scrollWidth - grid.clientWidth, document.documentElement.scrollWidth - innerWidth),
          past: Math.max(...cut.map((el) => el.getBoundingClientRect().right - rows.right))
        };
      });
    // Without the drawer at the narrowest window that docks one, then beside it: 1024 px opens the navigation and is the tightest again.
    await page.setViewportSize({ width: 820, height: 800 });
    await expect.poll(async () => (await measure()).title).toBeGreaterThanOrEqual(160);
    await app.roadmap.row('Epic Now').click();
    await expect(app.items.drawer()).toBeVisible();
    for (const width of [820, 860, 900, 940, 1000, 1023, 1024, 1060, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      // The narrowest tree of all keeps a little less: the status glyph stays.
      await expect.poll(async () => (await measure()).title, `${width}`).toBeGreaterThanOrEqual(width === 820 ? 135 : 160);
      const { status, sideways, past } = await measure();
      expect(status, `${width}`).toBeGreaterThanOrEqual(16);
      expect(sideways, `${width}`).toBeLessThanOrEqual(0);
      expect(past, `${width}`).toBeLessThanOrEqual(0);
    }
  });

  test('a narrow head of Blocked as a sort key keeps its icon beside the arrow and the number', async ({ lif, app, page }) => {
    await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    for (const width of [860, 1060]) {
      await page.setViewportSize({ width, height: 800 });
      await app.goto('/items?view=roadmap&sort=title&sort=blocked');
      const head = page.locator('[data-column-head="blocked"]');
      await expect(head.locator('svg.lucide-ban'), `${width}`).toBeVisible();
      await expect(head.locator('[data-mark]:visible'), `${width}`).toHaveCount(1);
      await expect(head.locator('[data-rank="2"]:visible'), `${width}`).toHaveCount(1);
      // What shows stays within its column and the gaps beside it.
      const past = await head.evaluate((button) => {
        const cell = button.closest('[role="columnheader"]')!.getBoundingClientRect();
        const parts = [...button.querySelectorAll('svg, [data-rank]')].map((el) => el.getBoundingClientRect()).filter((box) => box.width > 0);
        return Math.max(cell.left - Math.min(...parts.map((box) => box.left)), Math.max(...parts.map((box) => box.right)) - cell.right);
      });
      expect(past, `${width}`).toBeLessThanOrEqual(8);
    }
  });

  test('"Blocked" as one of two sort keys is read in full', async ({ lif, app, page }) => {
    await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    for (const sort of ['sort=blocked&sort=title', 'sort=title&sort=blocked']) {
      await app.goto(`/items?view=roadmap&${sort}`);
      const head = page.locator('[data-column-head="blocked"]');
      await expect(head).toContainText('Blocked');
      // Unrounded widths: what the word needs against the box it has.
      const missing = await head.evaluate((button) => {
        const word = [...button.querySelectorAll('span.truncate')].find((el) => el.textContent === 'Blocked')!;
        const range = document.createRange();
        range.selectNodeContents(word);
        return range.getBoundingClientRect().width - word.getBoundingClientRect().width;
      });
      expect(missing, sort).toBeLessThanOrEqual(0.01);
    }
  });

  test('a percentage stands only where its bar does; beside the drawer a blocked row says so before its title', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'the desk window at several widths');
    const { blocked } = await deepTree(lif);
    await app.goto('/items?view=roadmap');
    await expandAll(page);
    const row = app.roadmap.row(blocked);
    const beforeTitle = row.getByRole('gridcell').filter({ has: page.getByText(blocked) }).getByRole('img', { name: /^Blocked/ });
    const count = (name: 'percent' | 'bar') =>
      app.roadmap.grid().evaluate((grid, which) => {
        const cells = which === 'bar' ? [...grid.querySelectorAll('[role="row"][aria-level] :is(progress, [role="progressbar"])')] : [...grid.querySelectorAll('[role="row"][aria-level] [role="gridcell"]')].filter((cell) => /^\d+%$/.test(cell.textContent ?? ''));
        return cells.filter((cell) => cell.getBoundingClientRect().width > 0).length;
      }, name);
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect.poll(() => count('bar')).toBeGreaterThan(0);
    expect(await count('percent')).toBe(await count('bar'));
    await expect(beforeTitle).toBeHidden();
    await expect(row.getByRole('img', { name: /^Blocked/ })).toHaveCount(1);
    await page.setViewportSize({ width: 1060, height: 800 });
    await expect.poll(() => count('bar')).toBe(0);
    expect(await count('percent')).toBe(0);
    await app.roadmap.row('Epic Now').click();
    await expect(app.items.drawer()).toBeVisible();
    await page.setViewportSize({ width: 820, height: 800 });
    await expect(beforeTitle).toBeVisible();
    await expect(row.getByRole('img', { name: /^Blocked/ })).toHaveCount(1);
  });

  test('a sort key whose column the tree has let go is named in the head', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'the desk window at several widths');
    const line = await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    await page.setViewportSize({ width: 820, height: 800 });
    await app.goto(`/items?view=roadmap&sort=blocked&sort=title&item=${line}`);
    await expect(app.items.drawer()).toBeVisible();
    // The head with the title, by its column menu: the drawer is not modal here.
    const head = page.getByRole('columnheader').filter({ has: page.locator('[data-column-head="title"]') });
    await expect(head).toContainText('Blocked', { useInnerText: true });
    await expect(head).toHaveAccessibleName(/Blocked ?, sorted ascending, key 1/);
    // Three keys, two of them gone: every number is read in full.
    await app.goto(`/items?view=roadmap&sort=id&sort=blocked&sort=title&item=${line}`);
    await expect(head).toHaveAccessibleName(/Blocked ?, sorted ascending, key 2/);
    await expect.poll(() => head.evaluate((cell) => cell.scrollWidth - cell.clientWidth)).toBeLessThanOrEqual(0);
    await app.goto('/items?view=roadmap&sort=blocked&sort=title');
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect(page.locator('[data-column-head="blocked"]')).toBeVisible();
    await expect(head).not.toContainText('Blocked', { useInnerText: true });
  });

  test('the heads of the Roadmap have the form of the heads of the List', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'the word heads of the desk window');
    await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
    const look = (head: Locator) => head.evaluate((el) => (({ textTransform, fontWeight, fontSize, letterSpacing, color }) => ({ textTransform, fontWeight, fontSize, letterSpacing, color }))(getComputedStyle(el)));
    await app.goto('/items?view=roadmap');
    const tree = await look(page.locator('[data-column-head="title"]'));
    await app.goto('/items');
    const list = await look(app.items.table().getByRole('columnheader', { name: /^Title/ }).getByRole('button'));
    expect(tree).toEqual(list);
    expect(tree.fontWeight).toBe('600');
  });

  test('every entry of an item menu of the List, of checked rows and of the Archive leads with an icon', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desk', 'right-click of the desk');
    const epic = await lif.create('Epic Menu', { type: 'epic' });
    await lif.create('Child one', { parent: epic });
    await lif.create('Child two', { parent: epic });
    const bare = () => page.getByRole('menu').getByRole('menuitem').evaluateAll((entries) => entries.filter((e) => !e.querySelector('svg.lucide:not(.lucide-chevron-right)')).map((e) => e.textContent));
    const check = async (opener: Locator) => {
      await opener.click({ button: 'right' });
      await expect(page.getByRole('menuitem').first()).toBeVisible();
      expect(await bare()).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    };
    await app.goto('/items');
    await check(app.items.row(/Child one/).getByRole('gridcell').nth(1));
    for (const title of ['Child one', 'Child two']) await page.getByRole('checkbox', { name: `Select ${title}` }).check();
    await check(app.items.row(/Child one/).getByRole('gridcell').nth(1));
    const done = await lif.create('Old entry', { status: 'completed' });
    await lif.graphql(`mutation { archiveItem(id: "${done}") }`);
    await app.goto('/archive');
    await check(app.items.row(/Old entry/).getByRole('gridcell').nth(1));
  });
});

test('on a touch screen 820 px wide the heads of the Roadmap are as high as those of the List', async ({ lif, app, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'the coarse pointer is the touch of the phone project');
  await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  await page.setViewportSize({ width: 820, height: 1100 });
  const height = async (head: Locator) => (await head.boundingBox())!.height;
  await app.goto('/items?view=roadmap');
  await expect.poll(() => height(page.locator('[data-column-head="title"]'))).toBeGreaterThanOrEqual(44);
  await app.goto('/items');
  await expect.poll(() => height(app.items.table().getByRole('columnheader', { name: /^Title/ }).getByRole('button'))).toBeGreaterThanOrEqual(44);
});

test('on a phone a deep title keeps its room, the row menus stay in line and a blocked row says so before its title', async ({ lif, app, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  const { blocked } = await deepTree(lif);
  await app.goto('/items?view=roadmap');
  await expandAll(page);
  await expect(app.roadmap.row('Task open')).toBeVisible();
  // Four levels: line, epic, feature, task. The leaves and the element whose work is all done.
  const titles = app.roadmap.grid().locator('[role="row"][aria-level="4"] [role="gridcell"].flex-1, [role="row"][aria-level="3"] [role="gridcell"].flex-1');
  const narrowest = (level: number) => app.roadmap.grid().locator(`[role="row"][aria-level="${level}"] [role="gridcell"].flex-1`).evaluateAll((cells) => Math.min(...cells.map((cell) => cell.getBoundingClientRect().width)));
  for (const [width, least] of [
    [390, 135],
    [360, 110]
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(titles.first()).toBeVisible();
    await expect.poll(() => narrowest(4), `${width}`).toBeGreaterThanOrEqual(least);
    expect(await narrowest(3), `${width}`).toBeGreaterThanOrEqual(least);
    const menus = await app.roadmap.grid().getByRole('button', { name: /^Actions for / }).evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().right)));
    expect(new Set(menus).size, `${width}`).toBe(1);
    expect(await app.roadmap.grid().evaluate((grid) => Math.max(grid.scrollWidth - grid.clientWidth, document.documentElement.scrollWidth - innerWidth)), `${width}`).toBeLessThanOrEqual(0);
    await expect(app.roadmap.grid().getByText('all done').filter({ visible: true }), `${width}`).toHaveCount(0);
    await expect(app.roadmap.row(blocked).getByRole('img', { name: /^Blocked/ }), `${width}`).toBeVisible();
  }
});

test('on a phone the view menu of the Roadmap offers no Progress; a saved off setting stays', async ({ lif, app, page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'phone only');
  await lif.create('Line Now', { type: 'milestone', status: 'in-progress' });
  await app.goto('/items?view=roadmap&progress=0');
  await app.roadmap.settings().click();
  await expect(app.roadmap.setting('Hide done')).toBeVisible();
  await expect(app.roadmap.setting('Progress')).toHaveCount(0);
  await app.roadmap.setting('Hide done').click();
  await expect(page).toHaveURL(/hidedone=1/);
  await expect(page).toHaveURL(/progress=0/);
});
