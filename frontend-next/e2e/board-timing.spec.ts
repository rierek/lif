import { expect, test } from './app';
import { frames } from './perf';

// The frame guard of a drag on the Board (beans-ao1w): a card carried over a board of 2,000 items at 60 Hz, judged by the
// compositor trace.

const ITEMS = 2000;

test('a card dragged over 2,000 items draws no frame above 50 ms', { tag: '@timing' }, async ({ browser, lif, app, page }, testInfo) => {
  test.setTimeout(120_000);
  lif.writeItems(ITEMS);
  await lif.waitCount(ITEMS, 60_000);
  await app.goto('/items?view=board');
  await expect(page.getByRole('status').filter({ hasText: '2,000 cards' }).or(page.getByRole('status').filter({ hasText: '2000 cards' }))).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  const card = (await page.locator('[data-board-item]').first().boundingBox())!;
  const board = (await page.locator('[data-board]').boundingBox())!;
  await page.mouse.move(card.x + 40, card.y + 40);
  await page.mouse.down();
  await page.mouse.move(card.x + 60, card.y + 40, { steps: 4 });
  await expect(page.getByTestId('board-hand')).toBeVisible();

  // Across all columns and back, and down and up, clear of the edges that scroll by themselves.
  const wave = (at: number, period: number) => Math.abs(((at / period) % 2) - 1);
  const run = await frames(browser, page, (at) => page.mouse.move(board.x + board.width * (0.2 + 0.6 * wave(at, 60)), board.y + board.height * (0.3 + 0.4 * wave(at, 45))));
  await page.keyboard.press('Escape');
  await page.mouse.up();

  await testInfo.attach('frames', { body: JSON.stringify(run), contentType: 'application/json' });
  console.log('board drag', JSON.stringify(run));
  expect(run.drawn).toBeGreaterThan(250);
  expect(run.longestMs).toBeLessThanOrEqual(50);
});
