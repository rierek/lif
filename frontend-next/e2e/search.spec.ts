import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { ItemToolbarPage, refuseSearch } from './pages';
import { instrument } from './perf';

const row = (page: Page, title: string | RegExp) => page.getByRole('row', { name: title });
const shown = (page: Page) => find(page).count();

const find = (page: Page) => new ItemToolbarPage(page);

test.describe('search', () => {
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
    await expect(empty).toContainText('Nothing in 2 items matches zzzqqq.');
    await expect(empty.getByRole('button')).toHaveText(['Clear search', 'Search the archive']);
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
    await expect(page.getByTestId('found-nothing').getByRole('button')).toHaveText(['Clear search', 'Search the archive']);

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

  test('shows the server error for a search it refuses and keeps the last result', async ({ page, lif }) => {
    await refuseSearch(page, 'refused', 'invalid search query');
    await lif.create('Needle one');
    await lif.create('Hay');
    await page.goto(`${lif.baseURL}/items`);
    await (await find(page).openSearch()).fill('needle');
    await expect(row(page, /Hay/)).toHaveCount(0);

    await (await find(page).openSearch()).fill('refused');
    await expect(page.getByTestId('search-error')).toContainText('invalid search query');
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

  // Limit 70 ms and tagged @timing (coordinator decision in beans-vd23): the table's own row model takes most of the
  // time at 6,000 rows, and one worker measured 48 to 61 ms. Getting under 50 ms is beans-8y9w.
  test('6,000 items: the rows follow the server answer within 70 ms', { tag: '@timing' }, async ({ page, lif }, testInfo) => {
    lif.writeItems(6000);
    await lif.create('Odd one', { status: 'draft' });
    await lif.waitCount(6001);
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
        if (!performance.getEntriesByName('lif:found-render').length && performance.getEntriesByName('lif:found-answer').length && result.startsWith('6000 of')) {
          performance.mark('lif:found-render');
        }
      }).observe(document, { childList: true, characterData: true, subtree: true });
      addEventListener('load', () => {
        armed = true;
      });
    });
    await page.goto(`${lif.baseURL}/items?x.status=draft`);
    await expect(shown(page)).toHaveText(/^6000 of/, { timeout: 20_000 });
    const [answer, render] = await page.evaluate(() => [
      performance.getEntriesByName('lif:found-answer').at(-1)?.startTime ?? null,
      performance.getEntriesByName('lif:found-render').at(-1)?.startTime ?? null
    ]);
    expect(answer).not.toBeNull();
    expect(render).not.toBeNull();
    const ms = render! - answer!;
    testInfo.annotations.push({ type: 'answer-to-rows-ms', description: ms.toFixed(1) });
    console.log(`search 6000: answer->rows ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThanOrEqual(70);
    expect(await page.locator('tbody tr').count()).toBeLessThan(200);
  });
});
