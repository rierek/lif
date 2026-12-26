import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { holdFeed, ItemToolbarPage, refuseSearch } from './pages';
import { instrument } from './perf';

const row = (page: Page, title: string | RegExp) => page.getByRole('row', { name: title });
const shown = (page: Page) => find(page).count();

const find = (page: Page) => new ItemToolbarPage(page);

test.describe('search', () => {
  test('says that it searches 300 ms after typing, and not before', async ({ page, lif }) => {
    await lif.create('Needle');
    await lif.create('Hay');
    const feed = await holdFeed(page);
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Hay/)).toBeVisible();
    const box = await find(page).openSearch();

    feed.hold();
    // The time is taken in the page: from the keystroke to the word.
    await page.evaluate(() => {
      addEventListener('input', () => ((window as any).typed ??= performance.now()), true);
      new MutationObserver(() => {
        const word = document.querySelector('[data-slot=result]')?.textContent === 'Searching…';
        if (word) (window as any).said ??= performance.now();
        else if ((window as any).said) (window as any).gone ??= performance.now();
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await box.fill('needle');
    // Seen frame by frame: the release below follows the word at once.
    await page.waitForFunction(() => (window as any).said);
    const after = await page.evaluate(() => (window as any).said - (window as any).typed);
    expect(after).toBeGreaterThanOrEqual(290);
    expect(after).toBeLessThan(800);
    feed.release();
    await expect(shown(page)).toHaveText('1 of 2');
    // Once said, the word stays long enough to be read.
    expect(await page.evaluate(() => (window as any).gone - (window as any).said)).toBeGreaterThanOrEqual(490);
  });

  for (const view of ['/items', '/items?view=roadmap', '/items?view=board', '/archive']) {
    test(`says nothing about no hits while the server has not answered: ${view}`, async ({ page, lif }) => {
      const line = await lif.create('Line', { type: 'milestone', status: 'in-progress' });
      await lif.create('Pier', { type: 'task', status: 'todo', parent: line });
      const feed = await holdFeed(page);
      await page.goto(`${lif.baseURL}${view}`);
      const box = await find(page).openSearch();
      await box.fill('peir');
      const nothing = page.getByTestId('found-nothing');
      await expect(nothing).toBeVisible();

      feed.hold();
      await box.fill('pier');
      await expect(nothing).toHaveCount(0, { timeout: 250 });
      await expect(shown(page)).toHaveText('Searching…');
      await expect(nothing).toHaveCount(0);
      feed.release();
      await expect(shown(page)).not.toHaveText('Searching…');
    });
  }

  test('narrows to the server result, follows live changes and shows all again when cleared', async ({ page, lif }) => {
    const hay = await lif.create('Hay');
    await lif.create('Needle one');
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Hay/)).toBeVisible();

    await (await find(page).openSearch()).fill('needle');
    await expect(row(page, /Needle one/)).toBeVisible();
    await expect(row(page, /Hay/)).toHaveCount(0);
    await expect(shown(page)).toHaveText('1 of 2');
    expect(new URL(page.url()).searchParams.get('q')).toBe('needle');

    // An item that starts to match, and one that is new, show without a keystroke.
    await lif.create('Another needle');
    await expect(row(page, /Another needle/)).toBeVisible({ timeout: 15_000 });
    lif.run(['update', hay, '--title', 'Hay needle']);
    await expect(row(page, /Hay needle/)).toBeVisible({ timeout: 15_000 });
    await expect(shown(page)).toHaveText('3 of 3');

    await (await find(page).openSearch()).fill('');
    await expect(shown(page)).toHaveText('3 items');
    await expect(find(page).search()).toHaveValue('');
  });

  test('shows an empty state with a headline, the text, the number of items searched, a button that clears the text and one to the archive', async ({ page, lif }) => {
    await lif.create('Something');
    await lif.create('Else');
    await page.goto(`${lif.baseURL}/items`);
    await (await find(page).openSearch()).fill('zzzqqq');
    const empty = page.getByTestId('found-nothing');
    await expect(empty.getByRole('heading', { level: 2, name: 'No items found' })).toBeVisible();
    await expect(empty).toContainText('Nothing in 2 items matches zzzqqq in title, description.');
    await expect(empty.getByRole('button')).toHaveText(['Search everywhere', 'Clear search', 'Search the archive']);
    // A search alone is cleared in its field: no chip, so no Clear all row beside the way out.
    await expect(find(page).clearAll()).toHaveCount(0);
    await expect(page.getByTestId('clear-search')).toHaveText('Clear search');
    await page.getByTestId('clear-search').click();
    await expect(row(page, /Something/)).toBeVisible();
    await expect(find(page).search()).toHaveValue('');
  });

  test('with text and filters the empty state has the buttons for the text; the filters-only state then offers Clear all', async ({ page, lif }) => {
    await lif.create('Something', { status: 'todo' });
    await lif.create('Else', { status: 'draft' });
    await page.goto(`${lif.baseURL}/items`);
    await find(page).openField('Status');
    await find(page).valueBox('draft').click();
    await find(page).close();
    await (await find(page).openSearch()).fill('zzzqqq');
    await expect(page.getByTestId('found-nothing')).toBeVisible();
    await expect(find(page).clearAll()).toBeVisible();
    await expect(page.getByTestId('found-nothing').getByRole('button')).toHaveText(['Search everywhere', 'Clear search', 'Search the archive']);

    await page.getByTestId('clear-search').click();
    await expect(find(page).search()).toHaveValue('');
    await expect(row(page, /Something/)).toBeVisible();
    await expect(row(page, /Else/)).toHaveCount(0);
    await expect(shown(page)).toHaveText('1 of 2');

    // The same filters with no row left: the sentence names the filters and the one button is the toolbar's reset.
    await find(page).openField('Status');
    await find(page).valueBox('todo').click();
    await find(page).close();
    const empty = page.getByTestId('found-nothing');
    await expect(empty).toContainText('Nothing in 2 items matches the filters.');
    await expect(empty.getByRole('button')).toHaveCount(1);
    await expect(page.getByTestId('clear-search')).toHaveCount(0);
    await page.getByTestId('found-nothing-clear-filters').click();
    await expect(shown(page)).toHaveText('2 items');
    await expect(find(page).search()).toHaveValue('');
  });

  test('says in plain words that a search was refused and keeps the last result', async ({ page, lif }) => {
    await refuseSearch(page, 'refused', 'invalid search query');
    await lif.create('Needle one');
    await lif.create('Hay');
    await page.goto(`${lif.baseURL}/items`);
    await (await find(page).openSearch()).fill('needle');
    await expect(row(page, /Hay/)).toHaveCount(0);

    await (await find(page).openSearch()).fill('refused');
    await expect(page.getByTestId('search-error')).toHaveText('The search did not run, so the list still shows the last result. Reload the page to try again.');
    await expect(row(page, /Needle one/)).toBeVisible();
    await expect(row(page, /Hay/)).toHaveCount(0);

    await (await find(page).openSearch()).fill('hay');
    await expect(page.getByTestId('search-error')).toHaveCount(0);
    await expect(row(page, /Hay/)).toBeVisible();
  });

  test('Back after a search returns to the view before it, however long the typing', async ({ page, lif }) => {
    await lif.create('Bravo');
    await lif.create('alpha');
    await page.goto(`${lif.baseURL}/items`);
    await find(page).sortBy('Title');
    await (await find(page).openSearch()).pressSequentially('alph');
    await expect(find(page).count()).toHaveText('1 of 2');
    await page.goBack();
    await expect(find(page).search()).toHaveValue('');
    await expect(find(page).count()).toHaveText('2 items');
    expect(new URL(page.url()).searchParams.getAll('sort')).toEqual(['title']);
    // Adding the sort key and choosing its field are two steps.
    await page.goBack();
    await page.goBack();
    await expect(find(page).sortButton()).toHaveAccessibleName('Sort: default order');
  });

  test('editing in the middle of the text keeps the cursor where it is', async ({ page, lif }) => {
    await lif.create('Bravo');
    await page.goto(`${lif.baseURL}/items`);
    const box = await find(page).openSearch();
    await box.fill('abcd');
    await box.press('ArrowLeft');
    await box.press('ArrowLeft');
    await box.pressSequentially('XYZ');
    await expect(box).toHaveValue('abXYZcd');
    await box.pressSequentially('!', { delay: 150 });
    await expect(box).toHaveValue('abXYZ!cd');
  });

  // What is checked is the behaviour: the rows of a server answer cost no more per row in a long list than in a short one. A
  // limit in ms measures the machine (70 ms failed about half the runs, beans-6igc), so one run compares 600 and 6,000 rows.
  test('6,000 items: showing a server answer costs no more per row than with 600', { tag: '@timing' }, async ({ page, lif }, testInfo) => {
    await instrument(page);
    // From the answer of the server to the commit that shows its result: the first message with an ID set after the load,
    // and the next change of the result line that names the 6000 rows found.
    await page.addInitScript(() => {
      const Native = window.WebSocket;
      let armed = false;
      window.WebSocket = class extends Native {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          this.addEventListener('message', (e) => {
            if (armed && typeof e.data === 'string' && e.data.includes('itemIdsChanged')) {
              performance.mark('lif:found-answer');
              armed = false;
            }
          });
        }
      };
      new MutationObserver(() => {
        const result = document.querySelector('[data-slot="result"]')?.textContent ?? '';
        // The one draft item is filtered out, so the answer shows as "n of n + 1".
        const [, found, all] = /^(\d+) of (\d+)$/.exec(result) ?? [];
        if (!performance.getEntriesByName('lif:found-render').length && performance.getEntriesByName('lif:found-answer').length && Number(all) - Number(found) === 1) {
          performance.mark('lif:found-render');
        }
      }).observe(document, { childList: true, characterData: true, subtree: true });
      addEventListener('load', () => {
        armed = true;
      });
    });
    const answerToRows = async (items: number) => {
      await lif.waitCount(items + 1);
      let best = Infinity;
      for (let run = 0; run < 3; run++) {
        await page.goto(`${lif.baseURL}/items?x.status=draft`);
        await expect(shown(page)).toHaveText(new RegExp(`^${items} of`), { timeout: 20_000 });
        const [answer, render] = await page.evaluate(() => [
          performance.getEntriesByName('lif:found-answer').at(-1)?.startTime ?? null,
          performance.getEntriesByName('lif:found-render').at(-1)?.startTime ?? null
        ]);
        expect(answer).not.toBeNull();
        expect(render).not.toBeNull();
        best = Math.min(best, render! - answer!);
      }
      testInfo.annotations.push({ type: `answer-to-rows-ms-${items}`, description: best.toFixed(1) });
      console.log(`search ${items}: answer->rows ${best.toFixed(1)} ms`);
      return best;
    };
    lif.writeItems(600);
    await lif.create('Odd one', { status: 'draft' });
    const short = await answerToRows(600);
    lif.writeItems(5400, 600);
    const long = await answerToRows(6000);
    // Ten times the rows may take at most seven times the time (measured: 4 to 5 times; with a 4 times slower CPU under 3, as the fixed
    // cost weighs more). A part that grows faster than the list shows once it is large enough to pass that; a slowdown of every row
    // alike, or a small quadratic part, does not.
    expect(long).toBeLessThan(7 * short);
    expect(await page.locator('tbody tr').count()).toBeLessThan(200);
  });
});

test.describe('search places', () => {
  const places = (page: Page) => page.locator('[data-slot=search]').getByRole('button', { name: /^Search (in|everywhere)/ });
  const place = (page: Page, name: string) => page.getByRole('menuitemcheckbox', { name });
  const asked = (page: Page) => new URL(page.url()).searchParams.getAll('in');
  const found = (page: Page) => async () => (await page.locator('tbody [data-testid="title"]').allTextContents()).sort();
  const head = (page: Page) => page.getByRole('button', { name: /^Title, column menu/ });

  async function seed(lif: { create: (title: string, opts?: { body?: string; tags?: string[]; extra?: Record<string, string> }) => Promise<string> }) {
    await lif.create('Phone holder');
    await lif.create('Charger', { body: 'For the phone.' });
    await lif.create('Cable', { tags: ['phone', 'zebra'] });
    await lif.create('Adapter', { extra: { device: 'phone' } });
  }

  // Criteria 14 and 15.
  test('the search looks only where the person picked, and tags and extra fields find their items', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Charger/)).toBeVisible();
    // A folded search shows no button.
    await expect(places(page)).toHaveCount(0);
    const box = await find(page).openSearch();
    await box.fill('phone');
    await expect.poll(found(page)).toEqual(['Charger', 'Phone holder']);
    await expect(places(page)).toHaveAccessibleName('Search in title, description');
    expect(asked(page)).toEqual([]);

    await places(page).click();
    await place(page, 'Description').click();
    await expect.poll(found(page)).toEqual(['Phone holder']);
    expect(asked(page)).toEqual(['title']);
    await expect(box).toHaveAttribute('placeholder', 'Search titles…');
    // The last checked place stays.
    await expect(place(page, 'Title and ID')).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    await expect(places(page)).toBeFocused();
    // Half a word is found in the title.
    await box.fill('hon');
    await expect.poll(found(page)).toEqual(['Phone holder']);

    await places(page).click();
    await place(page, 'Tags and extra fields').click();
    await page.keyboard.press('Escape');
    await box.fill('phone');
    await expect.poll(found(page)).toEqual(['Adapter', 'Cable', 'Phone holder']);
    expect(asked(page)).toEqual(['title', 'meta']);
    await page.reload();
    await expect(places(page)).toHaveAccessibleName('Search in title, fields');
    await expect.poll(found(page)).toEqual(['Adapter', 'Cable', 'Phone holder']);
  });

  test('the field keeps the choice while it has no text, and the address then says nothing of it', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Charger/)).toBeVisible();
    const box = await find(page).openSearch();
    const steps = await page.evaluate(() => history.length);
    await places(page).click();
    await place(page, 'Description').click();
    await expect(places(page)).toHaveAccessibleName('Search in title');
    await page.keyboard.press('Escape');
    expect(new URL(page.url()).search).toBe('');
    // No text, no step of the history.
    expect(await page.evaluate(() => history.length)).toBe(steps);

    await box.fill('phone');
    await expect.poll(found(page)).toEqual(['Phone holder']);
    expect(asked(page)).toEqual(['title']);
    await box.fill('');
    await expect(shown(page)).toHaveText('4 items');
    expect(asked(page)).toEqual([]);
    await expect(places(page)).toHaveAccessibleName('Search in title');
    await box.fill('phone');
    await expect.poll(found(page)).toEqual(['Phone holder']);
  });

  // Criterion 17.
  test('a limited search that finds nothing names its places and searches everywhere', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items?q=zebra`);
    const nothing = page.getByTestId('found-nothing');
    await expect(nothing).toContainText('Nothing in 4 items matches zebra in title, description.');
    await nothing.getByRole('button', { name: 'Search everywhere' }).click();
    await expect.poll(found(page)).toEqual(['Cable']);
    expect(asked(page)).toEqual(['title', 'body', 'meta']);
    await expect(places(page)).toHaveAccessibleName('Search everywhere');

    await (await find(page).openSearch()).fill('qqqq');
    await expect(nothing).toContainText('Nothing in 4 items matches qqqq.');
    await expect(nothing.getByRole('button', { name: 'Search everywhere' })).toHaveCount(0);
  });

  test('an unknown place in the address is ignored', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items?q=phone&in=bogus`);
    await expect.poll(found(page)).toEqual(['Charger', 'Phone holder']);
    await expect(places(page)).toHaveAccessibleName('Search in title, description');
  });

  test('"Search titles…" in the Title head opens the field on titles, also a second time', async ({ page, lif }) => {
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Charger/)).toBeVisible();
    const choose = async () => {
      await head(page).click();
      await page.getByRole('menuitem', { name: 'Search titles…' }).click();
      await expect(find(page).search()).toBeFocused();
      await expect(places(page)).toHaveAccessibleName('Search in title');
    };
    await choose();
    await find(page).search().fill('phone');
    await expect.poll(found(page)).toEqual(['Phone holder']);
    await places(page).click();
    await place(page, 'Description').click();
    await page.keyboard.press('Escape');
    await expect.poll(found(page)).toEqual(['Charger', 'Phone holder']);
    await find(page).filterButton().focus();
    await choose();
    await expect.poll(found(page)).toEqual(['Phone holder']);
    expect(asked(page)).toEqual(['title']);
  });

  test('"Search titles…" is off with its reason while rows are checked', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'a phone has no boxes');
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await page.getByRole('row', { name: /Charger/ }).getByRole('checkbox').check();
    const entry = page.getByRole('menuitem', { name: 'Search titles…' });
    await head(page).click();
    await expect(entry).toHaveAttribute('aria-disabled', 'true');
    await expect(entry).toHaveAccessibleDescription('Clear the selection first.');
    await page.keyboard.press('Escape');
    await page.getByRole('row', { name: /Charger/ }).getByRole('checkbox').uncheck();
    await head(page).click();
    await expect(entry).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('on a phone the open field takes the whole row', async ({ page, lif }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    await seed(lif);
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Charger/)).toBeVisible();
    await find(page).openSearch();
    const field = (await page.locator('[data-slot=search]').boundingBox())!;
    const bar = (await page.locator('[data-slot=data-view-toolbar]').boundingBox())!;
    expect(field.width).toBeGreaterThan(bar.width - 2);
    await expect(places(page)).toBeInViewport();
  });
});
