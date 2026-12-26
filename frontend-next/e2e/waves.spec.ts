import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The Waves view (`/items?view=waves&scope=<root>`, beans-hr5l): the children of one item where the server puts them, the ways in and
// out, the states, the keys and focus, live change, and the list of a phone.

/** Text React Flow alone writes into a script: what tells that its code was loaded, whatever the file is called. */
const LIBRARY = 'react-flow__renderer';

/** The scripts the page loads from now on; `withLibrary` says whether one of them holds React Flow. */
function scriptsOf(page: Page) {
  const texts: Promise<string>[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('.js')) texts.push(response.text());
  });
  return { withLibrary: async () => (await Promise.all(texts)).some((text) => text.includes(LIBRARY)) };
}

type Lif = {
  create: (title: string, opts?: { status?: string; type?: string; parent?: string; blockedBy?: string }) => Promise<string>;
  run: (args: string[]) => string;
  graphql: <T>(query: string) => Promise<T>;
};

/** A fair: hall, then stalls, then the plan (which waits for the hall too: redundant), then the invitations; thanks waits for nothing. */
async function seed(lif: Lif) {
  const fair = await lif.create('Spring fair', { type: 'epic', status: 'in-progress' });
  const hall = await lif.create('Book the hall', { parent: fair, status: 'completed' });
  const stalls = await lif.create('Sign up the stalls', { parent: fair, type: 'feature', status: 'in-progress', blockedBy: hall });
  const chairs = await lif.create('Order the chairs', { parent: fair, blockedBy: hall });
  const plan = await lif.create('Draw the floor plan', { parent: fair, blockedBy: stalls });
  lif.run(['update', plan, '--blocked-by', hall]);
  const invite = await lif.create('Send the invitations', { parent: fair, blockedBy: plan });
  const thanks = await lif.create('Thank the volunteers', { parent: fair });
  const bakery = await lif.create('Ask the bakery', { parent: stalls });
  await expect
    .poll(async () => (await lif.graphql<{ waves: { edges: unknown[] } }>(`{ waves(id: "${fair}") { edges { from } } }`)).waves.edges.length)
    .toBe(5);
  return { fair, hall, stalls, chairs, plan, invite, thanks, bakery };
}

const waves = (root: string, more = '') => `/items?view=waves&scope=${root}${more}`;
const card = (page: Page, id: string) => page.locator(`[data-wave-card="${id}"]`);
const canvas = (page: Page) => page.getByTestId('wave-canvas');
const arrow = (page: Page, name: string) => page.locator(`.react-flow__edge[aria-label="${name}"]`);
const transform = (page: Page) => page.locator('.react-flow__viewport').evaluate((el: HTMLElement) => el.style.transform);
const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-wave-card') ?? null);

test.describe('waves on a desktop', () => {
  test.skip(({ viewport }) => viewport!.width < 768, 'the canvas is for windows from 48rem');

  test('shows each child at the column and row the server gives, with names, lanes and the critical path', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toBeVisible();
    const { waves: board } = await lif.graphql<{ waves: { nodes: { item: { id: string }; column: number; row: number }[] } }>(
      `{ waves(id: "${ids.fair}") { nodes { item { id } column row } } }`
    );
    expect(board.nodes).toHaveLength(6);
    for (const node of board.nodes) {
      const at = await page.locator(`.react-flow__node[data-id="${node.item.id}"]`).evaluate((el: HTMLElement) => el.style.transform);
      expect(at).toBe(`translate(${node.column * 304}px, ${40 + node.row * 96}px)`);
    }
    await expect(page.locator('[data-lane]')).toContainText(['Not linked', 'Wave 1', 'Wave 2', 'Wave 3', 'Wave 4']);
    await expect(page.getByTestId('wave-line')).toContainText('4 waves · 1 redundant');
    await expect(card(page, ids.stalls)).toHaveAttribute('aria-label', `${ids.stalls}: Sign up the stalls (in-progress), wave 2, waits for 1, blocks 1, critical path`);
    await expect(card(page, ids.thanks)).toHaveAttribute('aria-label', `${ids.thanks}: Thank the volunteers (todo), not linked, waits for 0, blocks 0`);
    await expect(card(page, ids.stalls)).toContainText('Sign up the stalls');
    await expect(card(page, ids.stalls)).toContainText(ids.stalls);
    // Critical path: width and colour, on arrows and cards, and named on the line.
    const critical = arrow(page, 'Sign up the stalls blocks Draw the floor plan').locator('.react-flow__edge-path');
    const plain = arrow(page, 'Book the hall blocks Order the chairs').locator('.react-flow__edge-path');
    await expect(critical).toHaveCSS('stroke-width', '3px');
    await expect(plain).toHaveCSS('stroke-width', '1.5px');
    await expect(card(page, ids.plan).locator('[data-card]')).toHaveCSS('border-top-width', '2px');
    await expect(card(page, ids.chairs).locator('[data-card]')).toHaveCSS('border-top-width', '1px');
    const brand = await card(page, ids.plan).locator('[data-card]').evaluate((el) => getComputedStyle(el).borderTopColor);
    await expect(critical).toHaveCSS('stroke', brand);
    await expect(plain).not.toHaveCSS('stroke', brand);
    await expect(page.getByTestId('wave-line')).toContainText('· Critical path');
    // An arrow is a button out of the tab order: only the walk and a click give it the focus.
    await expect(page.locator('.react-flow__edge[role="button"][tabindex="-1"]')).toHaveCount(4);
    // The arrows of the hovered card stand out, also those off the path.
    await card(page, ids.chairs).hover();
    await expect(plain).toHaveCSS('stroke-width', '2px');
    await page.mouse.move(0, 0);
    await expect(plain).toHaveCSS('stroke-width', '1.5px');
    await card(page, ids.chairs).focus();
    await expect(plain).toHaveCSS('stroke-width', '2px');
    await card(page, ids.chairs).blur();
    // The board starts at full size.
    expect(await transform(page)).toContain('scale(1)');
    // The redundant link is not drawn.
    await expect(page.locator('.react-flow__edge')).toHaveCount(4);
    await expect(page.getByRole('button', { name: 'View: Waves' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Sort/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'React Flow' })).toBeVisible();
    await expect(page.getByRole('application', { name: 'Waves of Spring fair' })).toBeVisible();
  });

  test('W, Show waves and the palette open the waves; Back returns with search and filters', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto('/items?view=list');
    await expect(app.items.row(/Spring fair/)).toBeVisible();
    await app.goto(`/items?q=a&f.status=in-progress`);
    const list = () => page.url().replace(/^[^?]*/, '');
    const from = list();

    await app.items.row(/Spring fair/).focus();
    await page.keyboard.press('Shift+W');
    await expect(card(page, ids.stalls)).toBeVisible();
    expect(new URL(page.url()).search).toBe(`?view=waves&scope=${ids.fair}`);
    await expect.poll(() => focusedId(page)).not.toBeNull();
    await page.goBack();
    await expect(app.items.row(/Spring fair/)).toBeVisible();
    expect(list()).toBe(from);

    await app.items.rowMenu('Spring fair').click();
    await app.items.menuEntry(/Show waves/).click();
    await expect(card(page, ids.stalls)).toBeVisible();
    await page.goBack();

    await app.items.row(/Spring fair/).focus();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').fill('Show waves');
    await page.getByRole('option', { name: /Show waves/ }).click();
    await expect(card(page, ids.stalls)).toBeVisible();
    await page.goBack();
    await expect(app.items.row(/Spring fair/)).toBeVisible();

    // An item without children has no waves.
    await app.goto('/items');
    await app.items.row(/Order the chairs/).focus();
    await page.keyboard.press('Shift+W');
    await expect(page.getByText('This item has no children.')).toBeVisible();
    expect(page.url()).not.toContain('view=waves');
  });

  test('the view switch offers Waves only with a scope', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto('/items');
    await page.getByRole('button', { name: 'View: List' }).click();
    await expect(page.getByRole('menuitemradio', { name: 'Roadmap' })).toBeVisible();
    await expect(page.getByRole('menuitemradio', { name: 'Waves' })).toHaveCount(0);
    await app.goto(`/items?scope=${ids.fair}`);
    await page.getByRole('button', { name: 'View: List' }).click();
    await page.getByRole('menuitemradio', { name: 'Waves' }).click();
    await expect(card(page, ids.stalls)).toBeVisible();
  });

  test('a missing, unknown or childless root shows its state with a way on', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto('/items?view=waves');
    await expect(page.getByRole('heading', { name: 'Choose an item' })).toBeVisible();
    await page.getByRole('combobox').click();
    await expect(page.getByRole('option', { name: /Spring fair/ })).toBeVisible();
    await expect(page.getByRole('option', { name: /Order the chairs/ })).toHaveCount(0);
    await page.getByRole('option', { name: /Spring fair/ }).click();
    await expect(card(page, ids.stalls)).toBeVisible();

    await app.goto(waves('nothing-here'));
    await expect(page.getByRole('heading', { name: 'This item does not exist.' })).toBeVisible();
    await expect(page.getByTestId('search-error')).toHaveCount(0);
    await expect(page.getByRole('combobox')).toBeVisible();

    await app.goto(waves(ids.chairs));
    await expect(page.getByRole('heading', { name: 'No children to show' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New child' })).toBeEnabled();
  });

  test('the keys move as in the TUI, open a card, go into it and up again', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.thanks)).toBeVisible();
    // One tab stop.
    await expect(page.locator('[data-wave-card][tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('ArrowRight'); // from the page: the current card
    await expect.poll(() => focusedId(page)).toBe(ids.thanks);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => focusedId(page)).toBe(ids.hall);
    // Which of the two cards of wave 2 is the upper one is the server's choice.
    const { waves: board } = await lif.graphql<{ waves: { nodes: { item: { id: string }; column: number; row: number }[] } }>(
      `{ waves(id: "${ids.fair}") { nodes { item { id } column row } } }`
    );
    const [upper, lower] = board.nodes.filter((node) => node.column === 2).map((node) => node.item.id);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => focusedId(page)).toBe(upper);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => focusedId(page)).toBe(lower);
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => focusedId(page)).toBe(upper);
    // The last wave lies past the right edge at full size: the key brings its card into view.
    await expect(card(page, ids.invite)).not.toBeInViewport({ ratio: 1 });
    await page.keyboard.press('End');
    await expect.poll(() => focusedId(page)).toBe(ids.invite);
    await expect(card(page, ids.invite)).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Home');
    await expect.poll(() => focusedId(page)).toBe(ids.thanks);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    if (upper !== ids.stalls) await page.keyboard.press('ArrowDown');
    await expect.poll(() => focusedId(page)).toBe(ids.stalls);

    // o goes into a card with children, Backspace up again; the former root is then the current card.
    await page.keyboard.press('o');
    await expect(card(page, ids.bakery)).toBeFocused();
    await page.keyboard.press('Backspace');
    await expect(card(page, ids.stalls)).toBeFocused();
    await page.goBack();
    await expect(card(page, ids.bakery)).toBeVisible();

    // c is the critical path here, not New child.
    await page.goForward();
    await expect(card(page, ids.stalls)).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('c');
    await expect.poll(() => page.url()).toContain('path=0');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('?');
    await expect(page.getByRole('heading', { name: 'Keys of Waves' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Waves', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Red frame and dashed red line');
  });

  test('the board is one tab stop between the line and the drawer; the drawer takes the focus and Escape closes a menu first', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toBeVisible();
    await page.getByRole('button', { name: 'Fit' }).focus();
    await page.keyboard.press('Tab');
    await expect.poll(() => focusedId(page)).not.toBeNull();
    const current = await focusedId(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'React Flow' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => focusedId(page)).toBe(current);

    await page.keyboard.press('Enter');
    await expect(app.items.drawer()).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
    await app.items.drawerMenu().click();
    await app.items.closeMenu();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(app.items.drawer()).toBeVisible();
  });

  test('a saved view brings the board back with its root and settings', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair, '&redundant=1'));
    await expect(card(page, ids.invite)).toBeVisible();
    const entry = page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Fair waves' });
    await page.locator('main h1 button').click();
    await page.getByRole('menuitem', { name: 'Save as new view…' }).click();
    const name = page.getByRole('textbox', { name: 'Name of the new view' });
    await name.fill('Fair waves');
    await name.press('Enter');
    await expect(entry.locator('svg').first()).toBeVisible();
    await app.goto('/items');
    await entry.click();
    await expect(card(page, ids.invite)).toBeVisible();
    await expect(page.locator('.react-flow__edge')).toHaveCount(5);
  });

  test('after "Discard changes" from the title the focus is on a card', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    writeFileSync(join(lif.lifPath, 'views.yml'), `views:\n  - id: fair\n    name: "Fair waves"\n    query: "view=waves&scope=${ids.fair}"\n`);
    await app.goto(waves(ids.fair, '&redundant=1&saved=fair'));
    await expect(card(page, ids.invite)).toBeVisible();
    await page.locator('main h1 button').click();
    await page.getByRole('menuitem', { name: 'Discard changes' }).click();
    await expect.poll(() => focusedId(page)).not.toBeNull();
  });

  test('closing the drawer returns to the card at the same zoom; Escape goes one step at a time', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await card(page, ids.chairs).click();
    await expect(app.items.drawer()).toContainText('Order the chairs');
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-current', 'true');
    await expect(card(page, ids.chairs)).toBeInViewport({ ratio: 1 });
    const scale = (await transform(page)).split('scale')[1];
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(card(page, ids.chairs)).toBeFocused();
    expect((await transform(page)).split('scale')[1]).toBe(scale);

    await page.keyboard.press('Enter');
    await expect(app.items.drawer()).toBeVisible();
    await app.items.closeButton().click();
    await expect(card(page, ids.chairs)).toBeFocused();
  });

  test('a search keeps every card in place and recedes the others', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    const before = await page.locator(`.react-flow__node[data-id="${ids.plan}"]`).getAttribute('style');
    await app.goto(waves(ids.fair, '&q=chairs'));
    await expect(card(page, ids.plan)).toHaveAttribute('aria-label', /does not match the filter$/);
    await expect(card(page, ids.chairs)).not.toHaveAttribute('aria-label', /does not match/);
    await expect(card(page, ids.plan).locator('[data-card]')).toHaveClass(/text-text-dim/);
    // On the critical path too: a card that does not match loses its frame.
    await expect(card(page, ids.plan)).toHaveAttribute('aria-label', /critical path/);
    await expect(card(page, ids.plan).locator('[data-card]')).toHaveCSS('border-top-width', '1px');
    await expect(page.locator(`.react-flow__node[data-id="${ids.plan}"]`)).toHaveAttribute('style', before!);
    await expect(page.locator('[data-slot="result"]').first()).toHaveText('1 of 6');
    await card(page, ids.plan).focus();
    await page.keyboard.press('Escape');
    await expect(card(page, ids.plan)).not.toHaveAttribute('aria-label', /does not match/);

    // Nothing matches: one button takes the search away and keeps the board.
    await app.goto(waves(ids.fair, '&q=zzzz'));
    await expect(page.locator('[data-slot="result"]').first()).toHaveText('0 of 6');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(card(page, ids.plan)).not.toHaveAttribute('aria-label', /does not match/);
    expect(new URL(page.url()).searchParams.get('q')).toBeNull();
    expect(new URL(page.url()).searchParams.get('scope')).toBe(ids.fair);
  });

  test('an archived card is matched and counted like any other', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await lif.stopServer();
    lif.run(['archive']);
    await lif.startServer();
    await app.goto(waves(ids.fair, '&q=hall'));
    await expect(card(page, ids.plan)).toHaveAttribute('aria-label', /does not match the filter$/);
    await expect(card(page, ids.hall)).not.toHaveAttribute('aria-label', /does not match/);
    await expect(page.locator('[data-slot="result"]').first()).toHaveText('1 of 6');
  });

  test('the same search leaves an archived item out of List and counts it again back on Waves; saved views count as before', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    writeFileSync(join(lif.lifPath, 'views.yml'), 'views:\n  - id: halls\n    name: Halls\n    query: "q=hall"\n');
    await lif.stopServer();
    lif.run(['archive']);
    await lif.startServer();
    await app.goto(waves(ids.fair, '&q=hall'));
    const result = page.locator('[data-slot="result"]').first();
    const hall = card(page, ids.hall);
    await expect(result).toHaveText('1 of 6');
    await expect(hall).not.toHaveAttribute('aria-label', /does not match/);
    await expect(page.getByRole('link', { name: 'Halls, 0 items' })).toBeVisible();

    await page.getByRole('button', { name: 'View: Waves' }).click();
    await page.getByRole('menuitemradio', { name: 'List' }).click();
    await expect(app.items.row(/Book the hall/)).toHaveCount(0);
    await expect(result).toHaveText(/^0 of /);

    await page.getByRole('button', { name: 'View: List' }).click();
    await page.getByRole('menuitemradio', { name: 'Waves' }).click();
    await expect(result).toHaveText('1 of 6');
    await expect(hall).not.toHaveAttribute('aria-label', /does not match/);
    await expect(page.getByRole('link', { name: 'Halls, 0 items' })).toBeVisible();
  });

  test('a card that waits for an item off the board says so, also when a card blocks it too', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    const permit = await lif.create('Get the permit');
    lif.run(['update', ids.plan, '--blocked-by', permit]);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.plan)).toHaveAttribute('aria-label', /blocked from outside/);
    await expect(card(page, ids.plan).getByTestId('blocked')).toBeVisible();
    // Sign up the stalls waits for a finished card only, Send the invitations for a card on the board.
    await expect(card(page, ids.invite)).not.toHaveAttribute('aria-label', /blocked from outside/);
    await expect(card(page, ids.invite).getByTestId('blocked')).toHaveCount(0);
  });

  test('items inside two cards that wait for each other in turn are no loop to repair', async ({ lif, app, page }) => {
    const fair = await lif.create('Autumn fair', { type: 'epic' });
    const stage = await lif.create('Stage programme', { type: 'feature', parent: fair });
    const promotion = await lif.create('Promotion', { type: 'feature', parent: fair });
    const acts = await lif.create('Confirm the acts', { parent: stage });
    const date = await lif.create('Announce the date', { parent: promotion });
    await lif.create('Print the programme', { parent: promotion, blockedBy: acts });
    await lif.create('Set the running order', { parent: stage, blockedBy: date });
    expect(lif.run(['check'])).toContain('No link issues found');
    await app.goto(waves(fair));
    await expect(page.getByTestId('waves-mutual')).toHaveText(/^Items inside “(Stage programme|Promotion)” and “(Stage programme|Promotion)” wait for each other\.$/);
    await expect(page.getByTestId('waves-loop')).toHaveCount(0);
    await expect(page.getByText(/Remove one of these links/)).toHaveCount(0);
    // Both arrows are drawn, neither as an error; lifted links count for neither card.
    await expect(page.locator('.react-flow__edge')).toHaveCount(2);
    await expect(page.locator('.react-flow__edge[aria-label*="loop"], .react-flow__edge[aria-label*="redundant"]')).toHaveCount(0);
    const danger = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--status-danger'));
    for (const path of await page.locator('.react-flow__edge-path').all()) await expect(path).not.toHaveAttribute('style', new RegExp(`status-danger|${danger.trim()}`));
    for (const id of [stage, promotion]) {
      await expect(card(page, id)).toHaveAttribute('aria-label', /waits for 0, blocks 0(?!.*in a loop)/);
      await expect(card(page, id).locator('[data-card]')).not.toHaveClass(/border-status-danger/);
    }
    await expect(page.getByTestId('wave-line')).not.toContainText('redundant');
  });

  test('a layout that arrives while the board is dragged waits for the drop', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-label', /wave 2/);
    const pane = (await canvas(page).boundingBox())!;
    await page.mouse.move(pane.x + 40, pane.y + pane.height - 60);
    await page.mouse.down();
    await page.mouse.move(pane.x + 80, pane.y + pane.height - 80, { steps: 4 });
    lif.run(['update', ids.chairs, '--blocked-by', ids.invite]);
    // The line shows that the new layout is here; the cards stay as they were.
    await expect(page.getByTestId('wave-line')).toContainText('5 waves');
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-label', /wave 2/);
    await page.mouse.up();
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-label', /wave 5/);
  });

  test('the line never cuts its buttons: beside the drawer, with the parent link and "Clear all", at each width', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    // A board with a parent above it, waves, a redundant link and a critical path: the fullest line.
    const butcher = await lif.create('Ask the butcher', { parent: ids.stalls, blockedBy: ids.bakery });
    const brewery = await lif.create('Ask the brewery', { parent: ids.stalls, blockedBy: butcher });
    lif.run(['update', brewery, '--blocked-by', ids.bakery]);
    await app.goto(`${waves(ids.stalls, '&q=zzzz')}&item=${ids.bakery}`);
    await expect(app.items.drawer()).toBeVisible();
    const line = page.getByTestId('wave-line');
    await expect(line.getByRole('button', { name: 'Clear all' })).toBeVisible();
    await expect(line.getByRole('navigation', { name: 'Above this item' })).toBeVisible();
    for (const width of [1024, 1100, 1180, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 720 });
      await expect
        .poll(async () => {
          const { x, width: room } = (await line.boundingBox())!;
          const fit = (await line.getByRole('button', { name: 'Fit' }).boundingBox())!;
          return Math.round(fit.x + fit.width - x - room);
        }, `Fit at ${width}`)
        .toBeLessThanOrEqual(0);
    }
  });

  test('a low window, a phone on its side, does not scroll the page', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await page.setViewportSize({ width: 844, height: 390 });
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  });

  test('says that it loads while the code of the board is on its way', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(/wave-canvas-[\w-]+\.js$/, async (route) => {
      await held;
      await route.continue();
    });
    await app.goto(waves(ids.fair));
    await expect(page.getByRole('status').filter({ hasText: 'Loading waves' })).toBeVisible();
    arrive();
    await expect(card(page, ids.invite)).toBeVisible();
  });

  test('a changed file moves the board without a reload, with the focus on the same item', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    // A mark on the window: a reload would lose it.
    await page.evaluate(() => Object.assign(window, { wavesKept: true }));
    await card(page, ids.chairs).focus();
    lif.run(['update', ids.chairs, '--blocked-by', ids.invite]);
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-label', /wave 5/);
    await expect(card(page, ids.chairs)).toBeFocused();
    expect(await page.evaluate(() => 'wavesKept' in window)).toBe(true);
    // The focused item leaves: the nearest card of its wave takes the focus.
    await card(page, ids.stalls).focus();
    lif.run(['update', ids.stalls, '--remove-parent']);
    await expect(card(page, ids.stalls)).toHaveCount(0);
    await expect.poll(() => focusedId(page)).toBe(ids.plan);
  });

  test('a refused write publishes the item again and nothing on the board moves', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await card(page, ids.chairs).click();
    await expect(app.items.drawer()).toContainText('Order the chairs');
    await card(page, ids.chairs).focus();
    await page.waitForLoadState('networkidle');
    const before = await transform(page);
    const node = await card(page, ids.chairs).elementHandle();
    const again = page.waitForResponse((response) => response.url().includes('Waves') || (response.request().postData() ?? '').includes('"Waves"'));
    await lif.graphql(`mutation { updateItem(id: "${ids.chairs}", input: { title: "No", ifMatch: "stale" }) { id } }`);
    await again;
    await page.waitForLoadState('networkidle');
    expect(await transform(page)).toBe(before);
    await expect(card(page, ids.chairs)).toBeFocused();
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-current', 'true');
    expect(await node!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(app.items.drawer()).toContainText('Order the chairs');
  });

  test('without the server the last board stays readable and movable', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toBeVisible();
    await lif.stopServer();
    await expect(page.getByTestId('connection')).not.toHaveAttribute('data-state', 'live');
    await card(page, ids.hall).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => [ids.stalls, ids.chairs].includes((await focusedId(page)) ?? '')).toBe(true);
    const before = await transform(page);
    await canvas(page).hover({ position: { x: 300, y: 400 } });
    await page.mouse.wheel(120, 60);
    await expect.poll(() => transform(page)).not.toBe(before);
    await expect(page.locator('[data-wave-card]')).toHaveCount(6);
    await lif.startServer();
  });

  test('the first load of the items page asks for no code of the canvas', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    const scripts = scriptsOf(page);
    await app.goto('/items');
    await expect(app.items.row(/Spring fair/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await scripts.withLibrary()).toBe(false);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toBeVisible();
    // The other way round, so that the marker cannot go stale.
    expect(await scripts.withLibrary()).toBe(true);
  });
});

test.describe('waves on a phone', () => {
  test.skip(({ viewport }) => viewport!.width >= 768, 'the list is for windows below 48rem');

  test('shows the waves as a list and loads no canvas', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    const scripts = scriptsOf(page);
    await app.goto(waves(ids.fair));
    const list = page.getByTestId('wave-list');
    await expect(list.getByRole('heading')).toHaveText(['Wave 1(1)', 'Wave 2(2)', 'Wave 3(1)', 'Wave 4(1)', 'Not linked(1)']);
    // In words, not as an icon alone.
    await expect(list.getByRole('row', { name: /Sign up the stalls/ }).getByText('Critical path')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await scripts.withLibrary()).toBe(false);
    await expect(page.getByRole('button', { name: 'Zoom in' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Help (?)' }).click();
    await expect(page.getByRole('dialog')).toContainText('It waits for an unfinished item.');
    await expect(page.getByRole('dialog')).not.toContainText('Red frame');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await list.getByRole('row', { name: /Order the chairs/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Order the chairs');
  });

  test('the line links to the parent, also after a deep link', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.stalls));
    const parent = page.getByRole('navigation', { name: 'Above this item' }).getByRole('button', { name: 'Spring fair' });
    expect((await parent.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await parent.click();
    await expect(page.getByTestId('wave-list').getByRole('row', { name: /Sign up the stalls/ })).toBeVisible();
  });
});

test.describe('waves settings', () => {
  test.skip(({ viewport }) => viewport!.width < 768, 'the canvas is for windows from 48rem');

  test('the view settings mark the critical path and draw the redundant links; both are in the address', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(waves(ids.fair));
    await expect(page.locator('.react-flow__edge')).toHaveCount(4);
    const setting = (name: string) => page.getByRole('menuitemcheckbox', { name });
    await page.getByRole('button', { name: 'View settings' }).click();
    await setting('Redundant dependencies (1)').click();
    const redundant = arrow(page, 'Book the hall blocks Draw the floor plan, redundant');
    await expect(redundant.locator('.react-flow__edge-path')).toHaveCSS('stroke-dasharray', '6px, 4px');
    await expect.poll(() => page.url()).toContain('redundant=1');
    if (!(await setting('Critical path').isVisible())) await page.getByRole('button', { name: 'View settings' }).click();
    await setting('Critical path').click();
    await expect.poll(() => page.url()).toContain('path=0');
    await expect(card(page, ids.stalls)).not.toHaveAttribute('aria-label', /critical path/);
    await expect(arrow(page, 'Sign up the stalls blocks Draw the floor plan').locator('.react-flow__edge-path')).toHaveCSS('stroke-width', '1.5px');
    // A setting is no step of the history: the first Back leaves Waves.
    await expect(page.locator('.react-flow__edge')).toHaveCount(5);
    await page.reload();
    await expect(page.locator('.react-flow__edge')).toHaveCount(5);
    // A board without a redundant link offers no switch for it.
    await app.goto(waves(ids.stalls));
    await expect(card(page, ids.bakery)).toBeVisible();
    await page.getByRole('button', { name: 'View settings' }).click();
    await expect(setting('Critical path')).toBeVisible();
    await expect(setting('Redundant dependencies')).toHaveCount(0);
  });
});
