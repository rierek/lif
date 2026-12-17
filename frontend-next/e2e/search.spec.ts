import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { instrument } from './perf';

const row = (page: Page, title: string | RegExp) => page.getByRole('row', { name: title });
const shown = (page: Page) => page.getByTestId('count');

test.describe('search', () => {
  test('narrows to the server result, follows live changes and shows all again when cleared', async ({ page, lif }) => {
    const hay = await lif.create('Hay');
    await lif.create('Needle one');
    await page.goto(`${lif.baseURL}/items`);
    await expect(row(page, /Hay/)).toBeVisible();

    await page.getByTestId('search').fill('needle');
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

    await page.getByTestId('search').fill('');
    await expect(shown(page)).toHaveText('3 items');
    await expect(page.getByTestId('search')).toHaveValue('');
  });

  test('shows an empty state with the text and a button that clears it', async ({ page, lif }) => {
    await lif.create('Something');
    await page.goto(`${lif.baseURL}/items`);
    await page.getByTestId('search').fill('zzzqqq');
    await expect(page.getByTestId('found-nothing')).toContainText('zzzqqq');
    await page.getByTestId('clear-search').click();
    await expect(row(page, /Something/)).toBeVisible();
    await expect(page.getByTestId('search')).toHaveValue('');
  });

  test('shows the server error for a text it cannot parse and keeps the last result', async ({ page, lif }) => {
    await lif.create('Needle one');
    await lif.create('Hay');
    await page.goto(`${lif.baseURL}/items`);
    await page.getByTestId('search').fill('needle');
    await expect(row(page, /Hay/)).toHaveCount(0);

    await page.getByTestId('search').fill('"unclosed');
    await expect(page.getByTestId('search-error')).toContainText('invalid search query');
    await expect(row(page, /Needle one/)).toBeVisible();
    await expect(row(page, /Hay/)).toHaveCount(0);

    await page.getByTestId('search').fill('hay');
    await expect(page.getByTestId('search-error')).toHaveCount(0);
    await expect(row(page, /Hay/)).toBeVisible();
  });

  test('6,000 items: the rows follow the server answer within 50 ms', async ({ page, lif }, testInfo) => {
    lif.writeItems(6000);
    await lif.create('Odd one', { status: 'draft' });
    await lif.waitCount(6001);
    await instrument(page);
    // From the answer of the server to the commit that shows its result: the first message with an ID set after the load,
    // and the next change of the count (`data-shown`) in the page.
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
        if (!performance.getEntriesByName('lif:found-render').length && performance.getEntriesByName('lif:found-answer').length) {
          performance.mark('lif:found-render');
        }
      }).observe(document, { attributes: true, attributeFilter: ['data-shown'], subtree: true });
      addEventListener('load', () => {
        armed = true;
      });
    });
    await page.goto(`${lif.baseURL}/items?x.status=draft`);
    await expect(shown(page)).toHaveAttribute('data-shown', '6000', { timeout: 20_000 });
    const [answer, render] = await page.evaluate(() => [
      performance.getEntriesByName('lif:found-answer').at(-1)?.startTime ?? null,
      performance.getEntriesByName('lif:found-render').at(-1)?.startTime ?? null
    ]);
    expect(answer).not.toBeNull();
    expect(render).not.toBeNull();
    const ms = render! - answer!;
    testInfo.annotations.push({ type: 'answer-to-rows-ms', description: ms.toFixed(1) });
    console.log(`search 6000: answer->rows ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThanOrEqual(50);
    expect(await page.locator('tbody tr').count()).toBeLessThan(200);
  });
});
