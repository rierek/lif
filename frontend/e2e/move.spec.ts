import type { Locator, Page } from '@playwright/test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './app';
import type { App } from './pages';

// "Move" and "Move to parent…": the place among siblings and the parent, from the menu of the open item and of each child row.

const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const childRows = (app: App) => app.items.drawer().getByRole('grid', { name: 'Children' }).or(app.items.drawer().getByRole('treegrid', { name: 'Children' })).getByRole('row');
/** The titles of the child rows, top down. */
const order = (app: App, names: readonly string[]) => () =>
  childRows(app)
    .allInnerTexts()
    .then((rows) => rows.flatMap((row) => names.find((name) => row.includes(name)) ?? []));
const rowMenu = (app: App, title: string) => app.items.drawer().getByRole('button', { name: `Actions for ${title}`, exact: true });

/** Opens "Move" of an open item menu and picks a place. */
async function move(page: Page, place: string) {
  await entry(page, 'Move').click();
  await entry(page, place).click();
}

type Lif = Parameters<Parameters<typeof test>[2]>[0]['lif'];

/** An epic with its tasks, which have no hand order yet: they stand by title. */
async function plan(lif: Lif, names: readonly string[] = ['Alpha', 'Bravo', 'Delta'], parentStatus = 'todo') {
  const parent = await lif.create('Plan', { type: 'epic', status: parentStatus });
  const ids: Record<string, string> = {};
  for (const name of names) ids[name] = await lif.create(name, { parent });
  return { parent, ids };
}

const front = (lif: Lif, id: string) => readFileSync(join(lif.lifPath, readdirSync(lif.lifPath).find((file) => file.startsWith(`${id}--`))!), 'utf-8');

/** Runs `meanwhile` once, between the person's click and the server: what the write was made against has changed by then. */
async function before(page: Page, operation: string, meanwhile: () => Promise<void>) {
  let done = false;
  await page.route('**/api/graphql**', async (route) => {
    const request = route.request();
    if (!done && `${request.url()} ${request.postData()}`.includes(operation)) {
      done = true;
      await meanwhile();
    }
    await route.continue();
  });
}

const servedPriority = (lif: Lif, id: string) => expect.poll(async () => (await lif.graphql<{ item: { priority: string } }>(`{ item(id: "${id}") { priority } }`)).item.priority).toBe('high');

test.describe('move by menu', () => {
  test('a child goes down, up, to the bottom and to the top; the message names the place, and the ends are off with the reason', async ({ lif, app, page }) => {
    const { parent } = await plan(lif);
    const names = ['Alpha', 'Bravo', 'Delta'];
    await app.goto(`/items?item=${parent}`);
    await expect.poll(order(app, names)).toEqual(names);

    await rowMenu(app, 'Alpha').click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'To the top')).toHaveAccessibleDescription('Already the first with this status.');
    await expect(entry(page, 'One up')).toBeDisabled();
    await expect(entry(page, 'Out of its parent')).toBeEnabled();
    await entry(page, 'One down').click();
    await expect(said(page, 'Moved “Alpha” to place 2 of 3 in “Plan”.')).toBeVisible();
    await expect(said(page, 'This view keeps its own order.')).toHaveCount(0);
    await expect.poll(order(app, names)).toEqual(['Bravo', 'Alpha', 'Delta']);

    await rowMenu(app, 'Alpha').click();
    await move(page, 'One up');
    await expect.poll(order(app, names)).toEqual(names);
    await rowMenu(app, 'Alpha').click();
    await move(page, 'To the bottom');
    await expect.poll(order(app, names)).toEqual(['Bravo', 'Delta', 'Alpha']);
    await rowMenu(app, 'Alpha').click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'One down')).toHaveAccessibleDescription('Already the last with this status.');
    await expect(entry(page, 'To the bottom')).toBeDisabled();
    await entry(page, 'To the top').click();
    await expect.poll(order(app, names)).toEqual(names);

    // Undo puts it behind the sibling it followed.
    await undo(page).click();
    await expect(said(page, 'Restored “Alpha”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Bravo', 'Delta', 'Alpha']);
  });

  test('"One up" three times by keyboard keeps the focus on the menu button, and a second page shows the order', async ({ lif, app, page, context }) => {
    const names = ['Alpha', 'Bravo', 'Delta', 'Echo'];
    const { parent } = await plan(lif, names);
    await app.goto(`/items?item=${parent}`);
    await expect.poll(order(app, names)).toEqual(names);
    const other = await context.newPage();
    await other.goto(page.url());
    const otherRows = () => other.getByRole('row').filter({ hasText: /Alpha|Bravo|Delta|Echo/ }).filter({ has: other.getByRole('button', { name: /^Actions for / }) });
    const seen = () => other.locator('[data-swipe-direction] [role="row"]').allInnerTexts().then((rows) => rows.flatMap((row) => names.find((name) => row.includes(name)) ?? []));
    await expect(otherRows().first()).toBeVisible();

    const button = rowMenu(app, 'Echo');
    await button.focus();
    for (const at of [3, 2, 1]) {
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible();
      await page.keyboard.press('m');
      await expect(entry(page, 'Move')).toBeFocused();
      await page.keyboard.press('ArrowRight');
      await expect(entry(page, 'To the top')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(entry(page, 'One up')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(said(page, `Moved “Echo” to place ${at} of 4 in “Plan”.`)).toBeVisible();
      await expect(button).toBeFocused();
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await expect.poll(order(app, names)).toEqual(['Echo', 'Alpha', 'Bravo', 'Delta']);
    await expect.poll(seen).toEqual(['Echo', 'Alpha', 'Bravo', 'Delta']);

    // Escape leaves the submenu, then the menu, and gives the button the focus back.
    await page.keyboard.press('Enter');
    await page.keyboard.press('m');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('the menu of the open item moves it; in List the message says the view keeps its own order', async ({ lif, app, page }) => {
    const { ids } = await plan(lif);
    await app.goto(`/items?item=${ids.Delta}`);
    await app.items.drawerMenu().click();
    await move(page, 'To the top');
    await expect(said(page, 'Moved “Delta” to place 1 of 3 in “Plan”. This view keeps its own order.')).toBeVisible();
    await expect(app.items.drawerMenu()).toBeFocused();
    await app.items.drawerMenu().click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'One up')).toBeDisabled();
    await expect(entry(page, 'One down')).toBeEnabled();
  });

  test('the Archive draws no Roadmap, also with its view in the address: the message says so', async ({ lif, app, page }) => {
    const { ids } = await plan(lif);
    await app.goto(`/archive?view=roadmap&item=${ids.Delta}`);
    await app.items.drawerMenu().click();
    await move(page, 'To the top');
    await expect(said(page, 'Moved “Delta” to place 1 of 3 in “Plan”. This view keeps its own order.')).toBeVisible();
  });

  test('on a phone the submenu stands beside the menu, its long reasons wrapped', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    // The narrowest phone of the sizes the app promises.
    await page.setViewportSize({ width: 360, height: 800 });
    const { parent } = await plan(lif);
    await app.goto(`/items?item=${parent}`);
    await rowMenu(app, 'Alpha').click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'To the top')).toBeVisible();
    const menus = page.getByRole('menu');
    await expect
      .poll(async () => {
        const [menu, beside] = await Promise.all([menus.first().boundingBox(), menus.last().boundingBox()]);
        // Their borders may share a pixel.
        return beside!.x + beside!.width <= menu!.x + 2;
      })
      .toBe(true);
  });

  test('in Roadmap without a sort the hand order is on screen, and the message does not say otherwise', async ({ lif, app, page }) => {
    const { ids } = await plan(lif);
    await app.goto(`/items?view=roadmap&item=${ids.Alpha}`);
    await app.items.drawerMenu().click();
    await move(page, 'One down');
    await expect(said(page, 'Moved “Alpha” to place 2 of 3 in “Plan”.')).toBeVisible();
    await expect(said(page, 'This view keeps its own order.')).toHaveCount(0);
  });

  test('the children of an archived item have no menu', async ({ lif, app }) => {
    const { parent, ids } = await plan(lif, ['Alpha'], 'completed');
    lif.run(['update', ids.Alpha!, '-s', 'completed']);
    for (const id of [ids.Alpha!, parent]) await lif.graphql(`mutation { archiveItem(id: "${id}") }`);
    await app.goto(`/items?item=${parent}`);
    await expect(childRows(app)).toContainText(['Alpha']);
    await expect(rowMenu(app, 'Alpha')).toHaveCount(0);
  });

  test('an only child and a top-level item are off with their reasons', async ({ lif, app, page }) => {
    const { parent } = await plan(lif, ['Alpha']);
    await app.goto(`/items?item=${parent}`);
    await rowMenu(app, 'Alpha').click();
    await entry(page, 'Move').click();
    for (const place of ['To the top', 'One up', 'One down', 'To the bottom']) await expect(entry(page, place)).toHaveAccessibleDescription('No other sibling has this status.');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await app.items.drawerMenu().click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'Out of its parent')).toHaveAccessibleDescription('It has no parent.');
  });

  test('"Out of its parent" takes a child off the list, the focus goes to the title, and Undo restores parent and order', async ({ lif, app, page }) => {
    const names = ['Alpha', 'Bravo', 'Delta'];
    const { parent, ids } = await plan(lif);
    await app.goto(`/items?item=${parent}`);
    await rowMenu(app, 'Delta').click();
    await move(page, 'To the top');
    await expect.poll(order(app, names)).toEqual(['Delta', 'Alpha', 'Bravo']);

    await rowMenu(app, 'Delta').click();
    await move(page, 'Out of its parent');
    await expect(said(page, 'Moved “Delta” out of “Plan”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Alpha', 'Bravo']);
    await expect(app.items.drawer().getByRole('heading', { name: 'Plan' })).toBeFocused();
    expect(front(lif, ids.Delta!)).not.toContain('parent:');

    await undo(page).click();
    await expect(said(page, 'Restored “Delta”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Delta', 'Alpha', 'Bravo']);
    await expect(rowMenu(app, 'Delta')).toBeFocused();
  });

  test('a description with headings of its own leaves the focus to the title when a child leaves', async ({ lif, app, page }) => {
    const parent = await lif.create('Plan', { type: 'epic', body: '## Acceptance criteria' });
    await lif.create('Alpha', { parent });
    await app.goto(`/items?item=${parent}`);
    await expect(app.items.drawer().getByRole('heading', { name: 'Acceptance criteria' })).toBeVisible();
    await rowMenu(app, 'Alpha').click();
    await move(page, 'Out of its parent');
    await expect(said(page, 'Moved “Alpha” out of “Plan”.')).toBeVisible();
    await expect(app.items.drawer().getByRole('heading', { name: 'Plan' })).toBeFocused();
  });

  test('with two sheets side by side the focus stays in the older one, and its head menu keeps the newer one', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone shows one sheet');
    await page.setViewportSize({ width: 1700, height: 900 });
    const { parent, ids } = await plan(lif);
    await app.goto(`/items?item=${parent}&item=${ids.Bravo}`);
    const older = app.items.drawerOf('Plan');
    const newer = page.getByRole('heading', { name: 'Bravo', exact: true });
    await expect(newer).toBeVisible();
    await older.getByRole('button', { name: /^Actions for / }).first().click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'Out of its parent')).toBeVisible();
    await expect(newer).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await older.getByRole('button', { name: 'Actions for Delta', exact: true }).click();
    await move(page, 'Out of its parent');
    await expect(said(page, 'Moved “Delta” out of “Plan”.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Plan', exact: true })).toBeFocused();
  });

  test('a move that ends while another menu is open leaves the focus there', async ({ lif, app, page }) => {
    const names = ['Alpha', 'Bravo', 'Delta'];
    const { parent } = await plan(lif);
    await app.goto(`/items?item=${parent}`);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/graphql**', async (route) => {
      if (`${route.request().url()} ${route.request().postData()}`.includes('PlaceItem')) await held;
      await route.continue();
    });
    await rowMenu(app, 'Delta').click();
    await move(page, 'One up');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await rowMenu(app, 'Bravo').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[role="menu"]:focus, [role="menu"] :focus')).toHaveCount(1);
    release();
    await expect(said(page, 'Moved “Delta” to place 2 of 3 in “Plan”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Alpha', 'Delta', 'Bravo']);
    // Two frames: the focus would be taken with the next one.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(page.locator('[role="menu"]:focus, [role="menu"] :focus')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menu')).toHaveCount(1);
  });

  test('with the parent drawer not on screen, the message says the view keeps its own order', async ({ lif, app, page }) => {
    const { parent, ids } = await plan(lif);
    await app.goto(`/items?item=${parent}&item=${ids.Alpha}`);
    // Only the step on top draws: the parent is a spine or a line above it.
    await page.setViewportSize({ width: Math.min(page.viewportSize()!.width, 1100), height: 800 });
    await expect(page.getByRole('grid', { name: 'Children' })).toHaveCount(0);
    await app.items.drawerMenu().click();
    await move(page, 'One down');
    await expect(said(page, 'Moved “Alpha” to place 2 of 3 in “Plan”. This view keeps its own order.')).toBeVisible();
  });

  test('places count the siblings of one status, and the message names it where there are several', async ({ lif, app, page }) => {
    const { parent } = await plan(lif, ['Alpha', 'Bravo']);
    await lif.create('Running', { parent, status: 'in-progress' });
    await app.goto(`/items?item=${parent}`);
    await rowMenu(app, 'Alpha').click();
    await entry(page, 'Move').click();
    await expect(entry(page, 'One up')).toHaveAccessibleDescription('Already the first with this status.');
    await entry(page, 'One down').click();
    await expect(said(page, 'Moved “Alpha” to place 2 of 2 with status todo in “Plan”.')).toBeVisible();
  });

  test('in Roadmap a move past a sibling of another group says that the view keeps its own order', async ({ lif, app, page }) => {
    const parent = await lif.create('Plan', { type: 'epic' });
    await lif.create('Alpha', { parent, type: 'feature' });
    const bug = await lif.create('Bravo', { parent, type: 'bug', priority: 'low' });
    await app.goto(`/items?view=roadmap&item=${bug}`);
    await app.items.drawerMenu().click();
    await move(page, 'One up');
    await expect(said(page, 'Moved “Bravo” to place 1 of 2 in “Plan”. This view keeps its own order.')).toBeVisible();
  });

  test('the palette takes an item out of its parent by typing, and says why where there is none', async ({ lif, app, page }) => {
    const { parent, ids } = await plan(lif, ['Alpha']);
    await app.goto(`/items?item=${ids.Alpha}`);
    await expect(app.items.drawerMenu()).toBeVisible();
    await page.keyboard.press('Control+k');
    await palette(page).getByRole('combobox').fill('out of');
    await palette(page).getByRole('option', { name: /Out of its parent/ }).click();
    await expect(said(page, 'Moved “Alpha” out of “Plan”.')).toBeVisible();
    await app.goto(`/items?item=${parent}`);
    await expect(app.items.drawerMenu()).toBeVisible();
    await page.keyboard.press('Control+k');
    await palette(page).getByRole('combobox').fill('out of');
    await expect(palette(page).getByRole('option', { name: /Out of its parent/ })).toContainText('It has no parent.');
  });

  test('"Move to parent…" opens the palette at its step; Escape closes it; Undo brings parent and hand order back', async ({ lif, app, page }) => {
    const names = ['Alpha', 'Bravo', 'Delta'];
    const { parent } = await plan(lif);
    await lif.create('Later', { type: 'epic' });
    await app.goto(`/items?item=${parent}`);
    await rowMenu(app, 'Delta').click();
    await move(page, 'To the top');
    await expect.poll(order(app, names)).toEqual(['Delta', 'Alpha', 'Bravo']);

    await rowMenu(app, 'Delta').click();
    await entry(page, 'Move to parent…').click();
    await expect(palette(page)).toContainText('Move to parent');
    await expect(palette(page).getByRole('option', { name: /Later/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);
    await expect(rowMenu(app, 'Delta')).toBeFocused();

    await rowMenu(app, 'Delta').click();
    await entry(page, 'Move to parent…').click();
    await palette(page).getByRole('option', { name: /Later/ }).click();
    await expect(said(page, 'Moved “Delta” to “Later”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Alpha', 'Bravo']);
    await expect(app.items.drawer().getByRole('heading', { name: 'Plan' })).toBeFocused();

    await undo(page).click();
    await expect(said(page, 'Restored “Delta”.')).toBeVisible();
    await expect.poll(order(app, names)).toEqual(['Delta', 'Alpha', 'Bravo']);
    await expect(rowMenu(app, 'Delta')).toBeFocused();
  });

  test('a child of an archived parent moves among its siblings, and the message names the parent', async ({ lif, app, page }) => {
    const { parent, ids } = await plan(lif, ['Alpha', 'Bravo'], 'completed');
    await lif.graphql(`mutation { archiveItem(id: "${parent}") }`);
    await app.goto(`/items?item=${ids.Bravo}`);
    await app.items.drawerMenu().click();
    await move(page, 'One up');
    await expect(said(page, 'Moved “Bravo” to place 1 of 2 in “Plan”.')).toBeVisible();
    await app.items.drawerMenu().click();
    await move(page, 'Out of its parent');
    await expect(said(page, 'Moved “Bravo” out of “Plan”.')).toBeVisible();
    await undo(page).click();
    await expect(said(page, 'Restored “Bravo”.')).toBeVisible();
    expect(front(lif, ids.Bravo!)).toContain(`parent: ${parent}`);
  });

  test('a place for an item that changed meanwhile is refused with the reason, and nothing moves', async ({ lif, app, page }) => {
    const names = ['Alpha', 'Bravo'];
    const { parent, ids } = await plan(lif, names);
    await app.goto(`/items?item=${parent}`);
    await expect.poll(order(app, names)).toEqual(names);
    await before(page, 'PlaceItem', async () => {
      lif.run(['update', ids.Bravo!, '--priority', 'high']);
      await servedPriority(lif, ids.Bravo!);
    });
    await rowMenu(app, 'Bravo').click();
    await move(page, 'One up');
    await expect(said(page, 'Nothing was changed. “Bravo” changed on disk. Try again.')).toBeVisible();
    await expect(undo(page)).toHaveCount(0);
    expect(front(lif, ids.Bravo!)).not.toContain('order:');
  });

  for (const [what, meanwhile, reason] of [
    ['of a type the target does not allow', (lif: Lif, target: string) => lif.run(['update', target, '-t', 'task']), /Nothing was changed\. .*(parent|task)/],
    ['that would close a cycle', (lif: Lif, target: string, moved: string) => lif.run(['update', target, '--blocked-by', moved]), /Nothing was changed\. .*loop/]
  ] as const) {
    test(`a new parent ${what} is refused with the reason`, async ({ lif, app, page }) => {
      const moved = await lif.create('Plan', { type: 'epic' });
      const target = await lif.create('Later', { type: 'milestone' });
      await app.goto(`/items?item=${moved}`);
      await app.items.drawerMenu().click();
      await entry(page, 'Move to parent…').click();
      await before(page, 'UpdateItem', async () => {
        meanwhile(lif, target, moved);
        await expect.poll(async () => JSON.stringify(await lif.graphql(`{ item(id: "${target}") { type blockedByIds } }`))).toContain(what.includes('cycle') ? moved : '"task"');
      });
      await palette(page).getByRole('option', { name: /Later/ }).click();
      await expect(palette(page)).toContainText(reason);
      expect(front(lif, moved)).not.toContain('parent:');
    });
  }

  test('while the server is gone, "Move" and "Move to parent…" are off with the reason', async ({ lif, app, page }) => {
    const { ids } = await plan(lif);
    await app.goto(`/items?item=${ids.Bravo}`);
    await expect(app.items.drawerMenu()).toBeVisible();
    await lif.stopServer();
    await expect(app.connection.root()).toHaveAttribute('data-state', 'stale');
    await app.items.drawerMenu().click();
    for (const name of ['Move', 'Move to parent…']) {
      await expect(entry(page, name)).toBeDisabled();
      await expect(entry(page, name)).toHaveAccessibleDescription('The list may be out of date. Changes are paused.');
    }
    await lif.startServer();
  });

  test('the palette finds the places by typing, and the Sort button of List names the order it has', async ({ lif, app, page }, testInfo) => {
    const { ids } = await plan(lif);
    await app.goto(`/items?item=${ids.Alpha}`);
    await expect(app.items.drawerMenu()).toBeVisible();
    await page.keyboard.press('Control+k');
    await palette(page).getByRole('combobox').fill('move up');
    await expect(palette(page).getByRole('option', { name: /Move up/ })).toContainText('Already the first with this status.');
    await palette(page).getByRole('combobox').fill('move down');
    await palette(page).getByRole('option', { name: /Move down/ }).click();
    await expect(said(page, 'Moved “Alpha” to place 2 of 3 in “Plan”.')).toBeVisible();

    if (testInfo.project.name === 'phone') return;
    await app.goto('/items');
    await page.getByRole('button', { name: /^Sort/ }).click();
    await expect(page.getByText('Default order: status, priority, type, title')).toBeVisible();
  });

  test('a list of 200 children with long titles moves, and nothing scrolls sideways', async ({ lif, app, page }) => {
    const parent = await lif.create('Plan', { type: 'epic' });
    const long = 'A long title that goes on and on about every detail of the work there is to do '.repeat(2).trim();
    const name = (i: number) => `${String(i).padStart(3, '0')} ${long}`;
    for (let i = 0; i < 200; i++) {
      const id = `${parent.slice(0, -4)}z${String(i).padStart(3, '0')}`;
      writeFileSync(join(lif.lifPath, `${id}--child-${i}.md`), `---\n# ${id}\ntitle: ${name(i)}\nstatus: todo\ntype: task\nparent: ${parent}\ncreated_at: 2026-01-01T00:00:00Z\nupdated_at: 2026-01-01T00:00:00Z\n---\n`);
    }
    await lif.waitCount(201);
    await app.goto(`/items?item=${parent}`);
    await expect(childRows(app)).toHaveCount(200);
    const button: Locator = app.items.drawer().getByRole('button', { name: new RegExp(`^Actions for 199 `) });
    await button.click();
    await move(page, 'To the top');
    await expect(said(page, 'to place 1 of 200 in “Plan”.')).toBeVisible();
    await expect(childRows(app).first()).toContainText('199 A long title');
    await expect(button).toBeFocused();
    await button.click();
    await expect(entry(page, 'Move')).toBeInViewport();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('move and the board', () => {
  test('a card has "Move to parent…" and no "Move", and the focus follows the card to its new lane', async ({ lif, app, page }) => {
    await lif.create('Later', { type: 'epic' });
    await lif.create('Alpha');
    await app.goto('/items?view=board');
    const actions = page.getByRole('button', { name: 'Actions for Alpha', exact: true });
    await actions.click();
    await expect(entry(page, 'Move to parent…')).toBeVisible();
    await expect(entry(page, 'Move')).toHaveCount(0);
    await entry(page, 'Move to parent…').click();
    await palette(page).getByRole('option', { name: /Later/ }).click();
    await expect(said(page, 'Moved “Alpha” to “Later”.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-board-item]')?.textContent ?? '')).toContain('Alpha');
  });

  test('a phone board keeps the focus when the last card of a status is archived', async ({ lif, app, page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the strip of statuses is the phone board');
    await lif.create('Alpha', { status: 'completed' });
    await lif.create('Bravo');
    await app.goto('/items?view=board');
    const strip = page.getByRole('group', { name: 'Status' });
    await strip.getByRole('button', { name: 'completed 1' }).click();
    await page.getByRole('button', { name: 'Actions for Alpha', exact: true }).click();
    await entry(page, 'Archive').click();
    await expect(said(page, 'Archived “Alpha”.')).toBeVisible();
    await expect(strip.getByRole('button', { name: 'completed 0' })).toBeFocused();
  });
});
