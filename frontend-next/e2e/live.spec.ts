import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { PREFIX, startStrippingProxy } from './proxy';

// Measurement hooks in the page, installed before the app runs:
// - `window.__loaf`: long animation frames (start, duration);
// - mark `lif:first-row`: the first table row reached the DOM;
// - `window.__gaps`: the largest gap between two 10 ms timer ticks (input would wait that long).
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __loaf: { start: number; duration: number }[]; __gaps: number[] };
    w.__loaf = [];
    w.__gaps = [];
    new PerformanceObserver((list) =>
      list.getEntries().forEach((e) => w.__loaf.push({ start: e.startTime, duration: e.duration }))
    ).observe({ type: 'long-animation-frame', buffered: true });
    new MutationObserver((_records, observer) => {
      if (document.querySelector('tbody tr')) {
        performance.mark('lif:first-row');
        observer.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      w.__gaps.push(now - last);
      last = now;
    }, 10);
  });
}

const mark = (page: Page, name: string) =>
  page.evaluate((n) => performance.getEntriesByName(n).at(-1)?.startTime ?? null, name);

// The list renders a window of rows; `aria-rowcount` says how many there are (header included).
const rowCount = async (page: Page) => Number((await page.locator('table').getAttribute('aria-rowcount')) ?? 1) - 1;

test.describe('live store', () => {
  test('a snapshot of 6,000 items reaches the map in 10 ms and a row in 30 ms', async ({ page, lif }, testInfo) => {
    lif.writeItems(6000);
    await lif.waitCount(6000);
    await instrument(page);
    await page.goto(`${lif.baseURL}/items`);
    await expect.poll(() => mark(page, 'lif:snapshot-built'), { timeout: 20_000 }).not.toBeNull();
    await expect.poll(() => mark(page, 'lif:first-row')).not.toBeNull();

    const frame = (await mark(page, 'lif:snapshot-frame'))!;
    const built = (await mark(page, 'lif:snapshot-built'))!;
    const row = (await mark(page, 'lif:first-row'))!;
    testInfo.annotations.push({ type: 'frame-to-map-ms', description: (built - frame).toFixed(1) });
    testInfo.annotations.push({ type: 'frame-to-row-ms', description: (row - frame).toFixed(1) });
    console.log(`snapshot 6000: frame->map ${(built - frame).toFixed(1)} ms, frame->row ${(row - frame).toFixed(1)} ms`);
    expect(built - frame).toBeLessThanOrEqual(10);
    expect(row - frame).toBeLessThanOrEqual(30);
    expect(await rowCount(page)).toBe(6000);
    expect(await page.locator('tbody tr').count()).toBeLessThan(200);
  });

  test('a burst of 1,000 file writes shows at most 3 long frames, none above 100 ms', async ({ page, lif }) => {
    lif.writeItems(10);
    await lif.waitCount(10);
    await instrument(page);
    await page.goto(`${lif.baseURL}/items`);
    await expect.poll(() => rowCount(page)).toBe(10);

    const t0 = await page.evaluate(() => performance.now());
    lif.writeItems(1000, 10);
    await expect.poll(() => rowCount(page), { timeout: 30_000 }).toBe(1010);

    const frames = await page.evaluate(
      (from) => (window as unknown as { __loaf: { start: number; duration: number }[] }).__loaf.filter((f) => f.start >= from),
      t0
    );
    console.log(`burst 1000: ${frames.length} long frames`, frames.map((f) => Math.round(f.duration)));
    expect(frames.length).toBeLessThanOrEqual(3);
    expect(Math.max(0, ...frames.map((f) => f.duration))).toBeLessThanOrEqual(100);
  });

  test('a list row carries no body: the body loads with the open item', async ({ page, lif }) => {
    const [id] = lif.writeItems(1, 0, 'SECRET-BODY-TEXT');
    await lif.waitCount(1);
    const frames: string[] = [];
    page.on('websocket', (ws) => ws.on('framereceived', (f) => frames.push(String(f.payload))));
    const bodyRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('operationName=ItemBody')) bodyRequests.push(r.url());
    });

    await page.goto(`${lif.baseURL}/items`);
    await expect(page.locator('tbody tr', { hasText: 'Item 0' })).toBeVisible();
    expect(frames.join('')).toContain('INITIAL_SNAPSHOT');
    expect(frames.join('')).not.toContain('SECRET-BODY-TEXT');
    expect(bodyRequests).toEqual([]);

    await page.goto(`${lif.baseURL}/items/${id}/details`);
    await expect(page.getByTestId('details')).toContainText('SECRET-BODY-TEXT');
    expect(bodyRequests).toHaveLength(1);
  });

  test('on a 400 kbit/s link the rows show when the frame ends and the page stays responsive', async ({ page, lif }, testInfo) => {
    lif.writeItems(6000);
    await lif.waitCount(6000);
    const port = Number(new URL(lif.baseURL).port);
    const proxy = await startStrippingProxy(port, { socketBytesPerSecond: 50_000 });
    try {
      await instrument(page);
      const t0 = Date.now();
      await page.goto(`http://127.0.0.1:${proxy.port}${PREFIX}/items`);
      // While the frame crawls in, the page answers: timer ticks stay close to 10 ms.
      await page.waitForTimeout(1500);
      const waiting = await page.evaluate(() => (window as unknown as { __gaps: number[] }).__gaps);
      expect(await mark(page, 'lif:snapshot-built'), 'snapshot arrived before the link was slow').toBeNull();
      expect(Math.max(...waiting)).toBeLessThan(100);

      await expect.poll(() => mark(page, 'lif:snapshot-built'), { timeout: 60_000 }).not.toBeNull();
      const arrived = Date.now() - t0;
      await expect.poll(() => mark(page, 'lif:first-row')).not.toBeNull();
      const frame = (await mark(page, 'lif:snapshot-frame'))!;
      const row = (await mark(page, 'lif:first-row'))!;
      console.log(`slow link: snapshot arrived after ${arrived} ms, frame->row ${(row - frame).toFixed(1)} ms, max timer gap while waiting ${Math.max(...waiting).toFixed(0)} ms`);
      testInfo.annotations.push({ type: 'slow-link-arrived-ms', description: String(arrived) });
      testInfo.annotations.push({ type: 'slow-link-frame-to-row-ms', description: (row - frame).toFixed(1) });
      expect(row - frame).toBeLessThanOrEqual(30);
    } finally {
      await proxy.close();
    }
  });
});
