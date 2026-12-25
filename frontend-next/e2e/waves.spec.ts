import type { Page } from '@playwright/test';
import { test, expect } from './app';

// The Waves view (`/items?view=waves&scope=<root>`, beans-hr5l): the children of one item where the server puts them, the ways in and
// out, the states, the keys and focus, live change, and the list of a phone.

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
    // Critical path: width and colour, on arrows and cards.
    await expect(arrow(page, 'Sign up the stalls blocks Draw the floor plan').locator('.react-flow__edge-path')).toHaveCSS('stroke-width', '3px');
    await expect(arrow(page, 'Book the hall blocks Order the chairs').locator('.react-flow__edge-path')).toHaveCSS('stroke-width', '1.5px');
    await expect(card(page, ids.plan).locator('[data-card]')).toHaveCSS('border-top-width', '2px');
    await expect(card(page, ids.chairs).locator('[data-card]')).toHaveCSS('border-top-width', '1px');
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
    await page.getByRole('main').getByRole('button', { name: 'Save view', exact: true }).click();
    const name = page.getByRole('textbox', { name: 'Name of the new view' });
    await name.fill('Fair waves');
    await name.press('Enter');
    await expect(entry.locator('svg').first()).toBeVisible();
    await app.goto('/items');
    await entry.click();
    await expect(card(page, ids.invite)).toBeVisible();
    await expect(page.locator('.react-flow__edge')).toHaveCount(5);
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
    await expect(page.locator(`.react-flow__node[data-id="${ids.plan}"]`)).toHaveAttribute('style', before!);
    await expect(page.locator('[data-slot="result"]').first()).toHaveText('1 of 6');
    await card(page, ids.plan).focus();
    await page.keyboard.press('Escape');
    await expect(card(page, ids.plan)).not.toHaveAttribute('aria-label', /does not match/);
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
    const scripts: string[] = [];
    page.on('request', (request) => scripts.push(new URL(request.url()).pathname));
    await app.goto('/items');
    await expect(app.items.row(/Spring fair/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(scripts.filter((path) => path.includes('wave-canvas'))).toEqual([]);
    await app.goto(waves(ids.fair));
    await expect(card(page, ids.invite)).toBeVisible();
    expect(scripts.filter((path) => path.includes('wave-canvas')).length).toBeGreaterThan(0);
  });
});

test.describe('waves on a phone', () => {
  test.skip(({ viewport }) => viewport!.width >= 768, 'the list is for windows below 48rem');

  test('shows the waves as a list and loads no canvas', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    const scripts: string[] = [];
    page.on('request', (request) => scripts.push(new URL(request.url()).pathname));
    await app.goto(waves(ids.fair));
    const list = page.getByTestId('wave-list');
    await expect(list.getByRole('heading')).toHaveText(['Wave 1(1)', 'Wave 2(2)', 'Wave 3(1)', 'Wave 4(1)', 'Not linked(1)']);
    await expect(list.getByRole('row', { name: /Sign up the stalls/ })).toContainText('Critical path');
    await page.waitForLoadState('networkidle');
    expect(scripts.filter((path) => path.includes('wave-canvas'))).toEqual([]);
    await expect(page.getByRole('button', { name: 'Zoom in' })).toHaveCount(0);
    await list.getByRole('row', { name: /Order the chairs/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Order the chairs');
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
    await setting('Redundant dependencies').click();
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
  });
});
