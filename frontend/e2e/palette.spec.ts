import type { Page, Route } from '@playwright/test';
import { expect, test } from './app';

/** The search box in the header and the command palette it opens (beans-tw1i). */

const box = (page: Page) => page.getByRole('button', { name: 'Find an item or action' });
const palette = (page: Page) => page.getByRole('dialog', { name: 'Find an item or action' });
const field = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => palette(page).getByRole('option', { name });
const open = async (page: Page) => {
  await box(page).click();
  await expect(field(page)).toBeFocused();
};

/** The search text of an `ItemIds` request of the page, else null. */
function itemIdsSearch(body: string | null): string | null {
  if (body === null) return null;
  const { operationName, variables } = JSON.parse(body) as { operationName?: string; variables?: { filter?: { search?: string } } };
  return operationName === 'ItemIds' ? (variables?.filter?.search ?? null) : null;
}

/** `answer` for the server search of `text`; every other request goes on. */
const onSearch = (page: Page, text: string, answer: (route: Route) => unknown) =>
  page.route(
    (url) => url.pathname.endsWith('/graphql'),
    async (route) => void (await (itemIdsSearch(route.request().postData()) === text ? answer(route) : route.fallback()))
  );

/** Every text the page asked the server search for. */
function searches(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const text = itemIdsSearch(request.postData());
    if (text !== null) asked.push(text);
  });
  return asked;
}

test.describe('command palette', () => {
  test('the box stands on every page and opens the palette in the upper third', async ({ page, lif, app }, info) => {
    await lif.create('Alpha');
    const phone = info.project.name === 'phone';
    for (const url of ['/items', '/trash']) {
      await app.goto(url);
      await expect(box(page)).toBeVisible();
      await expect(box(page)).toHaveAttribute('aria-keyshortcuts', 'Control+K Meta+K :');
    }
    await app.goto('/items');
    const at = (await box(page).boundingBox())!;
    const live = (await page.getByTestId('connection').boundingBox())!;
    expect(at.x + at.width).toBeLessThanOrEqual(live.x);
    if (phone) {
      expect(at.height).toBeGreaterThanOrEqual(44);
      const brand = (await page.getByRole('banner').getByText('lif', { exact: true }).boundingBox())!;
      expect(brand.x + brand.width).toBeLessThanOrEqual(at.x);
      await expect(page.getByRole('banner')).toHaveCSS('position', 'sticky');
    } else {
      expect(at.width).toBe(320);
      await expect(box(page)).toContainText(/Ctrl K|⌘K/);
    }
    await open(page);
    const panel = (await palette(page).boundingBox())!;
    const height = page.viewportSize()!.height;
    if (phone) expect(panel.y).toBe(0);
    else {
      expect(panel.y).toBeGreaterThan(height * 0.1);
      expect(panel.y).toBeLessThan(height / 3);
      // The top edge stays while the list shrinks.
      await field(page).fill('trash');
      expect((await palette(page).boundingBox())!.y).toBe(panel.y);
    }
  });

  test('Mod+K and `:` open it, a character typed on the box goes into the field, and Esc gives the focus back', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    const help = page.getByRole('button', { name: 'Keys and legend (?)' });
    for (const key of ['Control+k', ':']) {
      await help.focus();
      await page.keyboard.press(key);
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveValue('');
      await page.keyboard.press('Escape');
      await expect(palette(page)).toBeHidden();
      await expect(help).toBeFocused();
    }
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeHidden();
    for (const typed of ['s', '?']) {
      await box(page).focus();
      await page.keyboard.press(typed);
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveValue(typed);
      await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(box(page)).toBeFocused();
    }
  });

  test('while a dialog is open Mod+K opens no palette; beside an open item it does', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(300);
    await expect(palette(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByRole('row', { name: /Alpha/ }).click();
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(field(page)).toBeFocused();
    // Esc closes the palette only; the drawer stays.
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
  });

  test('lists the pages, the other form of the Items page, Theme and Keys and legend, and runs each', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await open(page);
    await expect(palette(page).getByRole('option')).toHaveText([/^Open an item (or put the focus on a row|to act on it)/, /^New item/, /^Ready/, /^In progress/, /^Roadmap/, /^Show as roadmap/, /^Show as board/, /^Search this list/, /^Start/, /^Items/, /^Go to Archive/, /^Go to Problems/, /^Trash/, /^Theme/, /^Keys and legend/]);
    await option(page, 'Show as roadmap').click();
    await expect(page).toHaveURL(/roadmap/);
    await expect(app.roadmap.grid()).toBeVisible();
    await open(page);
    await option(page, 'Show as list').click();
    await expect(app.items.table()).toBeVisible();
    // The focus is on the cursor row of the list.
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="grid"]') !== null && document.activeElement?.closest('tr') === document.activeElement)).toBe(true);

    await open(page);
    await option(page, 'Search this list').click();
    await expect(page.getByRole('searchbox', { name: 'Search this list' })).toBeFocused();

    await open(page);
    await option(page, 'Trash').click();
    await expect(page).toHaveURL(/\/trash$/);
    await open(page);
    // The view "Roadmap" stands for the row of that name under "Go to".
    await expect(palette(page).getByRole('option')).toHaveText([/^Open an item (or put the focus on a row|to act on it)/, /^New item/, /^Ready/, /^In progress/, /^Roadmap/, /^Start/, /^Items/, /^Go to Archive/, /^Go to Problems/, /^Trash/, /^Theme/, /^Keys and legend/]);
    await option(page, /^Roadmap/).click();
    await expect(app.roadmap.grid()).toBeVisible();

    await open(page);
    await option(page, 'Theme').click();
    await expect(field(page)).toHaveAccessibleName('Find an item or action: Theme');
    await option(page, /^Dark/).click();
    await expect(palette(page)).toBeHidden();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await open(page);
    await field(page).fill('light');
    await option(page, 'Theme: Light').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(palette(page)).toBeHidden();
    await expect(box(page)).toBeFocused();

    const help = page.getByRole('button', { name: 'Keys and legend (?)' });
    await help.focus();
    await page.keyboard.press('Control+k');
    await option(page, 'Keys and legend').click();
    await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(help).toBeFocused();
  });

  test('finds items once after a pause: ID first, eight at most, "Show all" opens Items with the text alone', async ({ page, lif, app }) => {
    for (let n = 1; n <= 10; n++) await lif.create(`Needle number ${n}`);
    const other = await lif.create('Something else');
    const asked = searches(page);
    await app.goto('/items?ready=1');
    await open(page);
    await field(page).pressSequentially('needle', { delay: 20 });
    // Eight hits, "Show all" and "Search in".
    await expect(palette(page).getByRole('group', { name: 'Items' }).getByRole('option')).toHaveCount(10);
    expect(asked).toEqual(['needle']);
    // Actions stand above the items.
    await field(page).fill('s');
    await expect(palette(page).getByRole('group').first()).toHaveAccessibleName('Actions');

    await field(page).fill(other);
    await expect(palette(page).getByRole('group', { name: 'Items' }).getByRole('option').first()).toContainText('Something else');
    await field(page).fill('needle');
    await option(page, 'Show all 10 in the list').click();
    await expect(page).toHaveURL(/\/items\?q=needle$/);
    await expect(page.getByRole('row', { name: /Needle number 3/ })).toBeVisible();
  });

  test('a hit opens in the drawer; Enter before the answer opens the first hit of the present text', async ({ page, lif, app }) => {
    await lif.create('Alpha one');
    await lif.create('Beta two');
    await app.goto('/trash');
    await open(page);
    await field(page).fill('Beta');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Beta two' })).toBeVisible();
    await expect(page).toHaveURL(/\/items\?item=/);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null)).toBe(true);

    await page.keyboard.press('Control+k');
    await field(page).fill('Alpha');
    await option(page, /Alpha one/).click();
    await expect(page.getByRole('dialog', { name: 'Alpha one' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Beta two' })).toHaveCount(0);
  });

  test('a form with changes asks before a hit opens', async ({ page, lif, app }) => {
    await lif.create('Alpha one');
    await lif.create('Beta two');
    await app.goto('/items');
    await page.getByRole('row', { name: /Alpha one/ }).click();
    await app.edit.pencil().click();
    await app.edit.title().fill('Alpha changed');
    await page.keyboard.press('Control+k');
    await field(page).fill('Beta');
    await option(page, /Beta two/).click();
    await expect(app.edit.discardDialog()).toBeVisible();
  });

  test('a text the server cannot read and no answer are said in the group Items; actions stay usable', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    // No text makes the real server refuse a search, so the refusal is played here; the second route plays no answer.
    await onSearch(page, 'trash"', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: null, errors: [{ message: 'unclosed quote' }] }) })
    );
    let lost = true;
    await onSearch(page, 'alpha', (route) => (lost ? route.abort() : route.continue()));
    await app.goto('/items');
    await open(page);
    await field(page).fill('trash"');
    await expect(palette(page)).toContainText('The search did not run. Reload the page to try again.');
    await field(page).fill('trash');
    await expect(option(page, 'Trash')).toBeEnabled();
    await field(page).fill('alpha');
    await expect(palette(page)).toContainText('The server did not answer.');
    lost = false;
    await option(page, 'Try again').click();
    await expect(option(page, /Alpha/)).toBeVisible();
  });

  test('the palette code loads after the page, and then opens without the server', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    const loaded: string[] = [];
    page.on('request', (request) => loaded.push(request.url()));
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    await page.waitForLoadState('networkidle');
    // Not part of the first load; a moment later it comes by itself.
    expect(loaded.filter((url) => url.includes('palette-flow'))).toEqual([]);
    await expect.poll(() => loaded.filter((url) => url.includes('palette-flow')).length, { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    await lif.stopServer();
    await open(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await lif.startServer();
  });

  test('says the result after a pause in typing', async ({ page, lif, app }) => {
    await lif.create('Theme of the header');
    await app.goto('/items');
    await open(page);
    // A live region outside the dialog: the role query leaves out what the dialog hides from a screen reader.
    const said = (text: string) => page.getByRole('status').filter({ hasText: text });
    await field(page).fill('theme');
    await expect(said('5 results')).toHaveCount(1);
    await field(page).fill('zzzz');
    await expect(said('Nothing matches “zzzz”.')).toHaveCount(1);
    await onSearch(page, 'slow', () => {});
    await field(page).fill('slow');
    await expect(said('Searching')).toHaveCount(1);
  });

  test('a search without an answer runs again when the connection is back', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    // The palette code comes from the server too: it is here before the server goes.
    await open(page);
    await page.keyboard.press('Escape');
    await lif.stopServer();
    await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'stale');
    await open(page);
    await field(page).fill('alpha');
    await expect(palette(page)).toContainText('The server did not answer. The search runs again when the connection is back.');
    await lif.startServer();
    await expect(option(page, /Alpha/)).toBeEnabled({ timeout: 15_000 });
  });
});

test.describe('command palette: keys and focus', () => {
  test('keys typed before the code is there land in the field, and ? opens no help over it', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/palette-flow[^/]*\.js/, async (route) => {
      await held;
      await route.fallback();
    });
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('al?');
    release();
    await expect(field(page)).toHaveValue('al?');
    await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toHaveCount(0);
  });

  test('Mod+K with an open row menu closes the menu first and acts on that row', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await app.goto('/items');
    await page.getByRole('row', { name: /Alpha/ }).getByRole('button', { name: /actions/i }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(field(page)).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(palette(page)).toHaveAccessibleDescription(/Alpha/);
  });

  test('opening the hit whose drawer is open puts the focus into the drawer', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha');
    await app.goto(`/items?item=${id}`);
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await field(page).fill('Alpha');
    await option(page, /^Alpha/).click();
    await expect(palette(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[data-swipe-direction]'))).toBe(true);
  });

  /** Holds the palette's code back until `release`. */
  async function held(page: Page) {
    let release = () => {};
    const wait = new Promise<void>((resolve) => (release = resolve));
    await page.route(/palette-flow[^/]*\.js/, async (route) => {
      await wait;
      await route.fallback();
    });
    return () => release();
  }

  test('code that does not load closes the palette, says so once and leaves the keys to the page', async ({ page, lif, app }) => {
    await lif.create('Alpha');
    await page.route(/palette-flow[^/]*\.js/, (route) => route.abort());
    await app.goto('/items');
    await expect(app.items.row('Alpha')).toBeVisible();
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('alert').filter({ hasText: 'could not be loaded' })).toHaveCount(1);
      await page.keyboard.press('?');
      await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Keys and legend' })).toHaveCount(0);
    }
  });

  test('while the code is on its way, Escape cancels the palette and reaches nothing behind it', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha');
    const release = await held(page);
    await app.goto(`/items?item=${id}`);
    await expect(page.getByRole('dialog', { name: 'Alpha' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Escape');
    release();
    await page.waitForLoadState('networkidle');
    await expect(palette(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`item=${id}`));
  });

  test('while the code is on its way, Backspace cuts the typed text and Enter saves no form', async ({ page, lif, app }) => {
    const id = await lif.create('Alpha');
    const release = await held(page);
    await app.goto(`/items?item=${id}`);
    await page.getByRole('dialog', { name: 'Alpha' }).getByRole('button', { name: 'Edit' }).click();
    await app.edit.title().fill('Alpha typed');
    await app.edit.title().focus();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('abc');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await expect(app.edit.title()).toHaveValue('Alpha typed');
    release();
    await expect(field(page)).toHaveValue('ab');
    expect((await lif.graphql<{ item: { title: string } }>(`{ item(id: "${id}") { title } }`)).item.title).toBe('Alpha');
  });
});

test.describe('where the finder searches', () => {
  const items = (page: Page) => palette(page).getByRole('group', { name: 'Items' });
  const searchIn = (page: Page) => option(page, /^Search in:/);

  test('the last row of the hits picks the places, Escape returns with the text, and the choice ends with the finder', async ({ page, lif, app }) => {
    await lif.create('Phone holder');
    await lif.create('Charger', { body: 'For the phone.' });
    await lif.create('Cable', { tags: ['phone'] });
    await app.goto('/items');
    await open(page);
    await field(page).fill('phone');
    await expect(items(page).getByRole('option').last()).toHaveText('Search in: title, description…');
    await expect(option(page, /Cable/)).toHaveCount(0);

    await searchIn(page).click();
    await expect(option(page, /Title and ID/)).toBeVisible();
    await option(page, /Description/).click();
    await expect(option(page, /Title and ID/)).toHaveAttribute('aria-disabled', 'true');
    await option(page, /Tags and extra fields/).click();
    await page.keyboard.press('Escape');

    await expect(field(page)).toHaveValue('phone');
    await expect(palette(page).getByRole('group', { name: 'Items · in title, fields' })).toBeVisible();
    await expect(option(page, /Cable/)).toBeVisible();
    await expect(option(page, /Phone holder/)).toBeVisible();
    await expect(option(page, /Charger/)).toHaveCount(0);

    await option(page, 'Search the archive for “phone”').click();
    await expect(page).toHaveURL(/\/archive/);
    expect(new URL(page.url()).searchParams.getAll('in')).toEqual(['title', 'meta']);

    await open(page);
    await field(page).fill('phone');
    await expect(searchIn(page)).toHaveText('Search in: title, description…');
    await expect(palette(page).getByRole('group', { name: /Items · in/ })).toHaveCount(0);
  });

  test('"Show all" takes the places along', async ({ page, lif, app }) => {
    for (let n = 1; n <= 9; n++) await lif.create(`Lamp ${n}`);
    await app.goto('/items');
    await open(page);
    await field(page).fill('lamp');
    await searchIn(page).click();
    await option(page, /Description/).click();
    await page.keyboard.press('Escape');
    await option(page, 'Show all 9 in the list').click();
    await expect(page).toHaveURL(/[?&]q=lamp/);
    expect(new URL(page.url()).searchParams.getAll('in')).toEqual(['title']);
  });
});

test('Trash takes the focus when the palette opens it, also while its code is slow to arrive', async ({ page, lif, app }) => {
  await lif.create('One', { status: 'todo' });
  await page.route('**/assets/trash-*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await app.goto('/items');
  await box(page).click();
  await option(page, 'Trash').click();
  await expect(page.getByRole('heading', { name: 'Trash' })).toBeFocused();
});
