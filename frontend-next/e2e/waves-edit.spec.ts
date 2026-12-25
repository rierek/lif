import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './app';
import { answerWrites, type App } from './pages';

// Drawing and removing dependencies on the Waves board (beans-8gjn). The criteria of the build contract are named in the titles (C1 to C12).

type Lif = {
  create: (title: string, opts?: { status?: string; type?: string; parent?: string; blockedBy?: string; blocking?: string }) => Promise<string>;
  run: (args: string[]) => string;
  graphql: <T>(query: string) => Promise<T>;
  lifPath: string;
};

/** A fair: hall, then stalls and chairs, then the plan (which waits for the hall too: redundant), then the invitations; thanks waits for nothing. */
async function seed(lif: Lif) {
  const fair = await lif.create('Spring fair', { type: 'epic', status: 'in-progress' });
  const hall = await lif.create('Book the hall', { parent: fair, status: 'completed' });
  const stalls = await lif.create('Sign up the stalls', { parent: fair, type: 'feature', status: 'in-progress', blockedBy: hall });
  const chairs = await lif.create('Order the chairs', { parent: fair, blockedBy: hall });
  const plan = await lif.create('Draw the floor plan', { parent: fair, blockedBy: stalls });
  lif.run(['update', plan, '--blocked-by', hall]);
  const invite = await lif.create('Send the invitations', { parent: fair, blockedBy: plan });
  const thanks = await lif.create('Thank the volunteers', { parent: fair });
  await expect
    .poll(async () => (await lif.graphql<{ waves: { edges: unknown[] } }>(`{ waves(id: "${fair}") { edges { from } } }`)).waves.edges.length)
    .toBe(5);
  return { fair, hall, stalls, chairs, plan, invite, thanks };
}

const waves = (root: string) => `/items?view=waves&scope=${root}`;
const card = (page: Page, id: string) => page.locator(`[data-wave-card="${id}"]`);
const arrow = (page: Page, name: string) => page.locator(`.react-flow__edge[aria-label="${name}"]`);
const bar = (page: Page) => page.getByTestId('dependency-bar');
const refusal = (page: Page) => page.getByTestId('waves-refusal');
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

/** What each item waits for, by the files: its own list only, as a command reads it. */
const waitsFor = (lif: Lif, id: string) => async () =>
  (await lif.graphql<{ item: { blockedByIds: string[] } }>(`{ item(id: "${id}") { blockedByIds } }`)).item.blockedByIds.sort();

/** The text of every item file, to tell that nothing was written. */
const files = (lif: Lif) =>
  readdirSync(lif.lifPath)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => readFileSync(join(lif.lifPath, name), 'utf-8'))
    .join('\n');

/** `b` on card `from`, then the focus on card `to`. */
async function aim(page: Page, from: string, to: string) {
  await card(page, from).focus();
  await page.keyboard.press('b');
  await card(page, to).focus();
}

/** The write is over: the board has the new layout, the bar is gone and the focus is back on card `id`. A second one waits for that. */
async function written(page: Page, id: string) {
  await expect(bar(page)).toHaveCount(0);
  await expect(card(page, id)).toBeFocused();
}

/** Opens the board of `root` once every card is there. */
async function board(app: App, page: Page, root: string, shown: string) {
  await app.goto(waves(root));
  await expect(card(page, shown)).toBeVisible();
}

test.describe('dependencies on the Waves board', () => {
  test.skip(({ viewport }) => viewport!.width < 768, 'a phone changes dependencies in the item form');

  test('C1 C7: b draws with the keys, the board shows the new waves, Undo takes it back', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.invite).focus();
    await page.keyboard.press('b');
    await expect(bar(page)).toContainText('“Send the invitations” blocks … Choose the item that waits.');
    await page.keyboard.press('Home');
    await expect(card(page, ids.thanks)).toBeFocused();
    await expect(bar(page)).toContainText('“Thank the volunteers” waits for “Send the invitations”.');
    await page.keyboard.press('Enter');
    await expect.poll(waitsFor(lif, ids.thanks)).toEqual([ids.invite]);
    await expect(toast(page, '“Thank the volunteers” waits for “Send the invitations”. Now in wave 5.')).toBeVisible();
    await expect(card(page, ids.thanks)).toHaveAttribute('aria-label', /wave 5, waits for 1/);
    await expect(card(page, ids.thanks)).toBeFocused();
    await expect(bar(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(waitsFor(lif, ids.thanks)).toEqual([]);
    await expect(toast(page, '“Thank the volunteers” no longer waits for “Send the invitations”.')).toBeVisible();
    await expect(card(page, ids.thanks)).toHaveAttribute('aria-label', /not linked/);

    // The second b, and the Draw button, draw as well.
    await aim(page, ids.thanks, ids.chairs);
    await page.keyboard.press('b');
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([ids.hall, ids.thanks].sort());
    await written(page, ids.chairs);
    await aim(page, ids.thanks, ids.stalls);
    await bar(page).getByRole('button', { name: 'Draw' }).click();
    await expect.poll(waitsFor(lif, ids.stalls)).toEqual([ids.hall, ids.thanks].sort());
  });

  test('C1: b, then a click on the second card draws; its own card, Cancel and the ground end the mode without a write', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const before = files(lif);
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    await card(page, ids.thanks).click();
    await expect(bar(page)).toHaveCount(0);
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    await bar(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(bar(page)).toHaveCount(0);
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    const canvas = (await page.getByTestId('wave-canvas').boundingBox())!;
    await page.mouse.click(canvas.x + 40, canvas.y + canvas.height - 40);
    await expect(bar(page)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(files(lif)).toBe(before);

    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    await card(page, ids.chairs).click();
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([ids.hall, ids.thanks].sort());
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('C2: while drawing each card the blocker waits for recedes, over hidden arrows too', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.invite).focus();
    await page.keyboard.press('b');
    // The plan directly, the stalls through it, the hall also over the arrow that is hidden.
    for (const id of [ids.plan, ids.stalls, ids.hall]) {
      await expect(card(page, id)).toHaveAttribute('aria-label', /would make a loop$/);
      await expect(card(page, id).locator('[data-card]')).toHaveClass(/text-text-dim/);
    }
    for (const id of [ids.chairs, ids.thanks, ids.invite]) await expect(card(page, id)).not.toHaveAttribute('aria-label', /would make a loop/);
    await expect(card(page, ids.chairs).locator('[data-card]')).not.toHaveClass(/text-text-dim/);
    // o, the arrow walk and Backspace rest while drawing.
    await page.keyboard.press(']');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('o');
    await expect(card(page, ids.invite)).toBeFocused();
    await expect(bar(page)).toContainText('blocks …');
    await page.keyboard.press('Escape');
    await expect(card(page, ids.plan)).not.toHaveAttribute('aria-label', /would make a loop/);
  });

  test('C3: a duplicate is named and its arrow selected, a hidden one is drawn', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const before = files(lif);
    await aim(page, ids.stalls, ids.plan);
    await expect(bar(page)).toContainText('“Draw the floor plan” already waits for “Sign up the stalls”.');
    await expect(bar(page).getByRole('button', { name: 'Draw' })).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toContainText('Dependency not drawn. Nothing was changed.');
    await expect(refusal(page)).toContainText('“Sign up the stalls” already blocks “Draw the floor plan”.');
    await expect(refusal(page)).not.toContainText('hidden');
    await expect(bar(page)).toContainText('“Sign up the stalls” blocks “Draw the floor plan”.');

    await expect(arrow(page, 'Book the hall blocks Draw the floor plan, redundant')).toHaveCount(0);
    await aim(page, ids.hall, ids.plan);
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toContainText('“Book the hall” already blocks “Draw the floor plan”. The arrow was hidden as redundant.');
    await expect(arrow(page, 'Book the hall blocks Draw the floor plan, redundant')).toHaveCount(1);
    await expect(bar(page)).toContainText('“Book the hall” blocks “Draw the floor plan”.');
    expect(files(lif)).toBe(before);
    await refusal(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(refusal(page)).toHaveCount(0);
  });

  test('C4: a refused loop names and marks its items, and no file changes', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const before = files(lif);
    await aim(page, ids.invite, ids.stalls);
    await expect(bar(page)).toContainText('“Sign up the stalls” waiting for “Send the invitations” would make a loop.');
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toContainText('This link would make a loop: “Sign up the stalls”');
    await expect(refusal(page)).toContainText('“Send the invitations”');
    for (const id of [ids.stalls, ids.plan, ids.invite]) await expect(card(page, id).locator('[data-card]')).toHaveClass(/border-status-danger/);
    await expect(card(page, ids.chairs).locator('[data-card]')).not.toHaveClass(/border-status-danger/);
    // The arrows of the loop in the dashed danger look, and the critical path rests.
    await expect(arrow(page, 'Sign up the stalls blocks Draw the floor plan').locator('.react-flow__edge-path')).toHaveCSS('stroke-dasharray', '8px, 4px');
    await expect(page.getByTestId('wave-line')).not.toContainText('Critical path');
    expect(files(lif)).toBe(before);
    await page.keyboard.press('Escape');
    await expect(refusal(page)).toHaveCount(0);
    await expect(card(page, ids.plan).locator('[data-card]')).not.toHaveClass(/border-status-danger/);
    await expect(page.getByTestId('wave-line')).toContainText('Critical path');
  });

  test('C5: the walk gives each arrow of a card the focus and a name that says what blocks what', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.plan).focus();
    const into = arrow(page, 'Sign up the stalls blocks Draw the floor plan');
    const redundant = arrow(page, 'Book the hall blocks Draw the floor plan, redundant');
    const out = arrow(page, 'Draw the floor plan blocks Send the invitations');
    await page.keyboard.press(']');
    // Into the card first, by the row of the blocker: which of the two is upper is the server's layout.
    const { waves: layout } = await lif.graphql<{ waves: { nodes: { item: { id: string }; row: number; column: number }[] } }>(
      `{ waves(id: "${ids.fair}") { nodes { item { id } row column } } }`
    );
    const at = (id: string) => layout.nodes.find((node) => node.item.id === id)!;
    const [first, second] = at(ids.hall).row <= at(ids.stalls).row ? [redundant, into] : [into, redundant];
    await expect(first).toBeFocused();
    await expect(first).toHaveAttribute('role', 'button');
    await expect(first).toHaveAttribute('aria-roledescription', 'dependency');
    await page.keyboard.press(']');
    await expect(second).toBeFocused();
    await page.keyboard.press('Shift+ArrowDown');
    await expect(out).toBeFocused();
    await expect(bar(page)).toContainText('“Draw the floor plan” blocks “Send the invitations”.');
    await page.keyboard.press(']');
    await expect(first).toBeFocused();
    await page.keyboard.press('[');
    await expect(out).toBeFocused();
    await page.keyboard.press('Shift+ArrowUp');
    await expect(second).toBeFocused();
    // Enter goes to Remove, Escape back to the card.
    await page.keyboard.press('Enter');
    await expect(bar(page).getByRole('button', { name: 'Remove' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page, ids.plan)).toBeFocused();
    await expect(bar(page)).toHaveCount(0);
    await expect(redundant).toHaveCount(0);
    // An arrow key on an arrow goes on from the card.
    await page.keyboard.press(']');
    await page.keyboard.press('ArrowRight');
    await expect(card(page, ids.invite)).toBeFocused();
    await expect(bar(page)).toHaveCount(0);
  });

  test('C6 C7: a removal takes the link from the file that holds it, on both sides; Undo stores it on the waiting item', async ({ lif, app, page }) => {
    const fair = await lif.create('Autumn fair', { type: 'epic' });
    const tent = await lif.create('Rent the tent', { parent: fair });
    const stage = await lif.create('Build the stage', { parent: fair });
    // The link is in the file of the blocker.
    lif.run(['update', tent, '--blocking', stage]);
    const lights = await lif.create('Hang the lights', { parent: fair, blockedBy: stage });
    await board(app, page, fair, lights);
    await card(page, stage).focus();
    await page.keyboard.press('[');
    await page.keyboard.press(']');
    await expect(arrow(page, 'Rent the tent blocks Build the stage')).toBeFocused();
    await page.keyboard.press('Delete');
    await expect(toast(page, '“Build the stage” no longer waits for “Rent the tent”.')).toBeVisible();
    await expect(arrow(page, 'Rent the tent blocks Build the stage')).toHaveCount(0);
    expect(files(lif)).not.toContain(`blocking:\n    - ${stage}`);
    expect(await waitsFor(lif, stage)()).toEqual([]);
    // The focus is on the card the walk began from.
    await expect(card(page, stage)).toBeFocused();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(waitsFor(lif, stage)).toEqual([tent]);
    await expect(arrow(page, 'Rent the tent blocks Build the stage')).toHaveCount(1);
    await written(page, stage);

    // Backspace removes too, and does not go up.
    await card(page, lights).focus();
    await page.keyboard.press(']');
    await expect(arrow(page, 'Build the stage blocks Hang the lights')).toBeFocused();
    await page.keyboard.press('Backspace');
    await expect.poll(waitsFor(lif, lights)).toEqual([]);
    expect(new URL(page.url()).searchParams.get('scope')).toBe(fair);
  });

  test('C7: Undo leaves an item that changed since', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await aim(page, ids.thanks, ids.chairs);
    await page.keyboard.press('Enter');
    await expect(toast(page, 'waits for')).toBeVisible();
    lif.run(['update', ids.chairs, '--priority', 'high']);
    await expect.poll(async () => (await lif.graphql<{ item: { priority: string } }>(`{ item(id: "${ids.chairs}") { priority } }`)).item.priority).toBe('high');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Nothing was undone. “Order the chairs” changed since.')).toBeVisible();
    expect(await waitsFor(lif, ids.chairs)()).toEqual([ids.hall, ids.thanks].sort());
  });

  test('C8: an item changed on disk stays as it is, and Apply again writes over what is there', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    // The file changes between the read of the page and its write.
    let changed = false;
    await answerWrites(page, 'AddBlockedBy', async (route) => {
      if (!changed) {
        changed = true;
        lif.run(['update', ids.chairs, '--priority', 'high']);
        await expect.poll(async () => (await lif.graphql<{ item: { priority: string } }>(`{ item(id: "${ids.chairs}") { priority } }`)).item.priority).toBe('high');
      }
      await route.continue();
    });
    await aim(page, ids.thanks, ids.chairs);
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toHaveText(/Nothing was changed\. “Order the chairs” changed on disk\./);
    expect(await waitsFor(lif, ids.chairs)()).toEqual([ids.hall]);
    await refusal(page).getByRole('button', { name: 'Apply again' }).click();
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([ids.hall, ids.thanks].sort());
    await expect(refusal(page)).toHaveCount(0);
    await expect(toast(page, '“Order the chairs” waits for “Thank the volunteers”.')).toBeVisible();
  });

  test('C9: a lifted arrow offers no removal and says where to change it', async ({ lif, app, page }) => {
    const fair = await lif.create('Winter fair', { type: 'epic' });
    const stage = await lif.create('Stage programme', { type: 'feature', parent: fair });
    const promotion = await lif.create('Promotion', { type: 'feature', parent: fair });
    const acts = await lif.create('Confirm the acts', { parent: stage });
    const print = await lif.create('Print the programme', { parent: promotion, blockedBy: acts });
    await board(app, page, fair, promotion);
    const before = files(lif);
    await card(page, stage).focus();
    await page.keyboard.press(']');
    await expect(arrow(page, 'Stage programme blocks Promotion, through items inside them')).toBeFocused();
    await expect(bar(page)).toContainText('Items inside “Stage programme” block items inside “Promotion”. Open one of them to change it.');
    await expect(bar(page).getByRole('button', { name: 'Remove' })).toHaveCount(0);
    await page.keyboard.press('Delete');
    await page.keyboard.press('Enter');
    await expect(bar(page).getByRole('button', { name: 'Close' })).toBeFocused();
    expect(files(lif)).toBe(before);
    expect(await waitsFor(lif, print)()).toEqual([acts]);
  });

  test('C10: the form of the waiting item with changes refuses with the reason and keeps what was typed', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.chairs).click();
    await app.edit.pencil().click();
    const title = app.edit.form().getByRole('textbox', { name: 'Title' });
    await title.fill('Order many chairs');
    // The form stands at the whole width: the board comes back with Collapse.
    await app.items.drawer().getByRole('button', { name: 'Collapse' }).click();
    await expect(card(page, ids.chairs)).toBeVisible();
    const before = files(lif);
    await aim(page, ids.thanks, ids.chairs);
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toContainText('Save or cancel the changes of the form first.');
    await expect(title).toHaveValue('Order many chairs');
    // So does a removal of an arrow into it.
    await card(page, ids.chairs).focus();
    await page.keyboard.press(']');
    await expect(arrow(page, 'Book the hall blocks Order the chairs')).toBeFocused();
    await page.keyboard.press('Delete');
    await expect(refusal(page)).toContainText('Dependency not removed.');
    await expect(refusal(page)).toContainText('Save or cancel the changes of the form first.');
    expect(files(lif)).toBe(before);
  });

  test('C10: with writes off b and Remove are refused with the reason', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.chairs).focus();
    await page.keyboard.press(']');
    await expect(arrow(page, 'Book the hall blocks Order the chairs')).toBeFocused();
    await lif.stopServer();
    await expect(page.getByTestId('connection')).not.toHaveAttribute('data-state', 'live');
    const off = 'The list may be out of date. Changes are paused.';
    await expect(bar(page).getByRole('button', { name: 'Remove' })).toBeDisabled();
    await expect(bar(page).getByRole('button', { name: 'Remove' })).toHaveAttribute('title', off);
    await page.keyboard.press('Delete');
    await expect(refusal(page)).toContainText(off);
    await refusal(page).getByRole('button', { name: 'Dismiss' }).click();
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    await expect(refusal(page)).toContainText(off);
    await expect(bar(page)).toHaveCount(0);
    await lif.startServer();
  });

  test('C10: a write without an answer says so', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await answerWrites(page, 'AddBlockedBy', (route) => route.abort('connectionreset'));
    await aim(page, ids.thanks, ids.chairs);
    await page.keyboard.press('Enter');
    await expect(refusal(page)).toHaveText(/No answer from the server\. The change may have been saved\./);
    await expect(refusal(page)).not.toContainText('Nothing was changed');
    await expect(bar(page)).toHaveCount(0);
  });

  test('C11: Escape while drawing ends the mode without a write, the drawer stays open', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const before = files(lif);
    await card(page, ids.chairs).click();
    await expect(app.items.drawer()).toContainText('Order the chairs');
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(app.items.drawer()).toBeVisible();
    await expect(card(page, ids.thanks)).toBeFocused();
    // Also with the focus in the drawer.
    await page.keyboard.press('b');
    await app.items.drawerMenu().focus();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(app.items.drawer()).toBeVisible();
    // The next Escape is the drawer's.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(files(lif)).toBe(before);
  });

  test('with nothing under way Escape on a button above the board takes no search; while drawing it ends the mode from there', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await app.goto(`${waves(ids.fair)}&q=chairs`);
    await expect(card(page, ids.chairs)).toBeVisible();
    const fit = page.getByRole('button', { name: 'Fit' });
    await fit.focus();
    await page.keyboard.press('Escape');
    await card(page, ids.thanks).focus();
    expect(new URL(page.url()).searchParams.get('q')).toBe('chairs');
    await page.keyboard.press('b');
    await fit.focus();
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('q')).toBe('chairs');
  });

  test('a new layout keeps the mode; when the blocker leaves it ends with the reason', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.thanks).focus();
    await page.keyboard.press('b');
    lif.run(['update', ids.chairs, '--blocked-by', ids.invite]);
    await expect(card(page, ids.chairs)).toHaveAttribute('aria-label', /wave 5/);
    await expect(bar(page)).toContainText('“Thank the volunteers” blocks …');
    lif.run(['update', ids.thanks, '--remove-parent']);
    await expect(bar(page)).toHaveCount(0);
    await expect(refusal(page)).toContainText('“Thank the volunteers” is no longer here.');
  });
});

/** One finger from `from` to `to`; `held` runs before it lifts. */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, held: () => Promise<void> = async () => {}) {
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [from]);
  for (let step = 1; step <= 8; step++) await send('touchMove', [{ x: from.x + ((to.x - from.x) * step) / 8, y: from.y + ((to.y - from.y) * step) / 8 }]);
  await held();
  await send('touchEnd', []);
}

const handle = (page: Page, id: string) => card(page, id).locator('.lif-draw-handle');
const middle = async (page: Page, locator: ReturnType<typeof card>) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test.describe('dependencies on the Waves board with a mouse', () => {
  test.skip(({ viewport }) => viewport!.width < 768, 'a phone changes dependencies in the item form');

  test('C1: a click on the handle, then on the second card, draws; the handle shows on hover', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await expect(handle(page, ids.thanks)).toHaveCSS('opacity', '0');
    await card(page, ids.thanks).hover();
    await expect(handle(page, ids.thanks)).toHaveCSS('opacity', '1');
    expect((await handle(page, ids.thanks).boundingBox())!.width).toBe(24);
    await handle(page, ids.thanks).click();
    await expect(bar(page)).toContainText('“Thank the volunteers” blocks …');
    // The handle opens no drawer.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await card(page, ids.chairs).hover();
    await expect(bar(page)).toContainText('“Order the chairs” waits for “Thank the volunteers”.');
    await card(page, ids.chairs).click();
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([ids.hall, ids.thanks].sort());
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('C1 C11: a drag from the handle to anywhere on a card draws; on the ground and after Escape it does nothing', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const before = files(lif);
    /** Drags from the handle of the thanks card to `to`, and `held` runs before the release. */
    const drag = async (to: { x: number; y: number }, held: () => Promise<void> = async () => {}) => {
      await card(page, ids.thanks).hover();
      const from = await middle(page, handle(page, ids.thanks));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await held();
      await page.mouse.up();
    };
    const pane = (await page.getByTestId('wave-canvas').boundingBox())!;
    await drag({ x: pane.x + 40, y: pane.y + pane.height - 40 });
    await expect(bar(page)).toHaveCount(0);
    await drag(await middle(page, card(page, ids.chairs)), async () => {
      await expect(bar(page)).toContainText('“Order the chairs” waits for “Thank the volunteers”.');
      await page.keyboard.press('Escape');
      await expect(bar(page)).toHaveCount(0);
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(files(lif)).toBe(before);

    // Near the left edge of the card, away from the handles.
    const box = (await card(page, ids.chairs).boundingBox())!;
    await drag({ x: box.x + 12, y: box.y + 12 });
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([ids.hall, ids.thanks].sort());
    await expect(bar(page)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('C5 C6: a click selects an arrow; Remove takes it away', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const chairs = arrow(page, 'Book the hall blocks Order the chairs');
    // Beside the middle of the curve: the hit area is wider than the line.
    const at = await chairs.locator('.react-flow__edge-path').evaluate((path: SVGPathElement) => {
      const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!);
      return { x: point.x, y: point.y };
    });
    await page.mouse.click(at.x, at.y + 7);
    await expect(chairs).toBeFocused();
    await expect(bar(page)).toContainText('“Book the hall” blocks “Order the chairs”.');
    await bar(page).getByRole('button', { name: 'Remove' }).click();
    await expect.poll(waitsFor(lif, ids.chairs)).toEqual([]);
    await written(page, ids.chairs);
    // A click on the ground leaves a selected arrow.
    await card(page, ids.plan).focus();
    await page.keyboard.press(']');
    await expect(bar(page)).toContainText('blocks');
    // Not the bottom left: the message of the removal stands there.
    const pane = (await page.getByTestId('wave-canvas').boundingBox())!;
    await page.mouse.click(pane.x + pane.width / 2, pane.y + pane.height - 80);
    await expect(bar(page)).toHaveCount(0);
  });

  test('C10: with writes off the cards have no handle', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await expect(handle(page, ids.thanks)).toHaveCount(1);
    await lif.stopServer();
    await expect(handle(page, ids.thanks)).toHaveCount(0);
    await lif.startServer();
    await expect(handle(page, ids.thanks)).toHaveCount(1);
  });
});

test.describe('dependencies on the Waves board by touch', () => {
  test.skip(({ viewport }) => viewport!.width < 768, 'a phone changes dependencies in the item form');
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

  test('C12: the handle and the arrow have a hit area of 44 px', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await expect(handle(page, ids.thanks)).toHaveCSS('opacity', '1');
    const box = (await handle(page, ids.thanks).boundingBox())!;
    expect([box.width, box.height]).toEqual([44, 44]);
    await expect(arrow(page, 'Book the hall blocks Order the chairs').locator('.react-flow__edge-interaction')).toHaveAttribute('stroke-width', '44');
  });

  test('C1: a tap on the handle, then on the second card, draws, also beside the open drawer', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    await card(page, ids.thanks).tap();
    await expect(app.items.drawer()).toBeVisible();
    await handle(page, ids.thanks).tap();
    await expect(bar(page)).toContainText('“Thank the volunteers” blocks …');
    expect((await bar(page).getByRole('button', { name: 'Cancel' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // The canvas is 268 px here: one finger pans to the next wave, the mode stays, a tap draws.
    const pane = (await page.getByTestId('wave-canvas').boundingBox())!;
    expect(Math.round(pane.width)).toBeLessThan(300);
    await swipe(page, { x: pane.x + pane.width - 20, y: pane.y + pane.height - 80 }, { x: pane.x + 20, y: pane.y + pane.height - 80 });
    await expect(bar(page)).toContainText('“Thank the volunteers” blocks …');
    await card(page, ids.hall).tap();
    await expect.poll(waitsFor(lif, ids.hall)).toEqual([ids.thanks]);
    await expect(app.items.drawer()).toContainText('Thank the volunteers');
  });

  test('C1: a drag from the handle with one finger draws', async ({ lif, app, page }) => {
    const ids = await seed(lif);
    await board(app, page, ids.fair, ids.thanks);
    const from = await middle(page, handle(page, ids.thanks));
    const to = await middle(page, card(page, ids.hall));
    await swipe(page, from, to, async () => {
      await expect(bar(page)).toContainText('“Book the hall” waits for “Thank the volunteers”.');
    });
    await expect.poll(waitsFor(lif, ids.hall)).toEqual([ids.thanks]);
  });
});
