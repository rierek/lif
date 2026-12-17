import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { PREFIX, startStrippingProxy } from './proxy';

const indicator = (page: Page) => page.getByTestId('connection');
const rowTitles = (page: Page) => page.locator('tbody tr:not(:has([data-testid="section"])) td:nth-child(5)');

/** Counts the WebSockets the page opens: a healthy socket must not be replaced. */
async function countSockets(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __sockets: number };
    w.__sockets = 0;
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        w.__sockets++;
      }
    };
  });
}
const sockets = (page: Page) => page.evaluate(() => (window as unknown as { __sockets: number }).__sockets);

test.describe('connection', () => {
  test('shows live while the feed runs, stale during a server restart, and recovers within 5 s', async ({
    page,
    lif
  }) => {
    await lif.create('Before restart');
    await page.goto(`${lif.baseURL}/items`);
    await expect(indicator(page)).toHaveAttribute('data-state', 'live');
    await expect(rowTitles(page)).toHaveText(['Before restart']);

    await lif.stopServer();
    await expect(indicator(page)).toHaveAttribute('data-state', 'stale');
    // The old rows stay, marked as possibly old.
    await expect(rowTitles(page)).toHaveText(['Before restart']);
    await expect(page.locator('[data-stale]')).toHaveCount(1);

    await lif.startServer();
    const back = Date.now();
    await expect(indicator(page)).toHaveAttribute('data-state', 'live', { timeout: 5_000 });
    console.log(`restart: live again ${Date.now() - back} ms after the server answered`);
    await expect(page.locator('[data-stale]')).toHaveCount(0);

    // The new subscription works, not only the indicator.
    lif.run(['create', 'After restart', '-t', 'task']);
    await expect.poll(() => rowTitles(page).allTextContents()).toContain('After restart');
  });

  test('closes a half-open socket after 25 s of silence, shows stale, and reconnects', async ({ page, lif }) => {
    await page.clock.install();
    const proxy = await startStrippingProxy(Number(new URL(lif.baseURL).port));
    try {
      await lif.create('Half open');
      await page.goto(`http://127.0.0.1:${proxy.port}${PREFIX}/items`);
      await expect(indicator(page)).toHaveAttribute('data-state', 'live');

      proxy.freeze(); // nothing arrives, nothing closes
      await page.clock.fastForward(24_000);
      await expect(indicator(page)).toHaveAttribute('data-state', 'live');
      await page.clock.fastForward(2_000);
      await expect(indicator(page)).toHaveAttribute('data-state', 'stale');
      await expect(page.locator('[data-stale]')).toHaveCount(1);

      // A socket opened into the frozen path never gets its handshake answer: it is dropped after 5 s and the next one works.
      proxy.thaw();
      await page.clock.runFor(6_000);
      await expect(indicator(page)).toHaveAttribute('data-state', 'live');
    } finally {
      await proxy.close();
    }
  });

  test.describe('wake after 30 s', () => {
    // The page was hidden or the device slept: timers did not run, the clock moved on.
    async function sleep(page: Page) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.clock.setSystemTime(Date.now() + 40_000);
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }

    test('keeps a healthy socket: the ping is answered', async ({ page, lif }) => {
      await page.clock.install();
      await countSockets(page);
      await lif.create('Wake healthy');
      await page.goto(`${lif.baseURL}/items`);
      await expect(indicator(page)).toHaveAttribute('data-state', 'live');
      await sleep(page);
      await page.clock.runFor(6_000);
      await expect(indicator(page)).toHaveAttribute('data-state', 'live');
      expect(await sockets(page)).toBe(1);
    });

    test('replaces a dead socket', async ({ page, lif }) => {
      await page.clock.install();
      await countSockets(page);
      const proxy = await startStrippingProxy(Number(new URL(lif.baseURL).port));
      try {
        await lif.create('Wake dead');
        await page.goto(`http://127.0.0.1:${proxy.port}${PREFIX}/items`);
        await expect(indicator(page)).toHaveAttribute('data-state', 'live');
        proxy.freeze();
        await sleep(page);
        // No answer to the ping: stale after 3 s, well before the 25 s of the silence watchdog.
        await page.clock.runFor(3_500);
        await expect(indicator(page)).toHaveAttribute('data-state', 'stale');
        proxy.thaw();
        await page.clock.runFor(6_000);
        await expect(indicator(page)).toHaveAttribute('data-state', 'live');
        expect(await sockets(page)).toBeGreaterThan(1);
      } finally {
        await proxy.close();
      }
    });
  });
});
