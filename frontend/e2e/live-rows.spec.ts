import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { instrument } from './perf';

/** The body rows in page order: a section heading reads `section:<status>`, an item its title. */
const lines = (page: Page) =>
  page.locator('tbody tr').evaluateAll((rows) =>
    rows.flatMap((row) => {
      const section = row.querySelector('[data-testid=section]');
      if (section) return [`section:${section.getAttribute('data-status')}`];
      const title = row.querySelector('[data-testid=title]')?.textContent;
      return title ? [title] : [];
    })
  );

const markOf = (page: Page, title: string) => page.getByRole('row', { name: new RegExp(title) }).getByTestId('blocked');

test.describe('live rows', () => {
  test('a status change from the CLI moves the row to its section within 2 s', async ({ page, lif }) => {
    const id = await lif.create('Mover', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Mover/ })).toBeVisible();
    lif.run(['update', id, '--status', 'in-progress']);
    await expect
      .poll(
        async () => {
          const all = await lines(page);
          const at = all.indexOf('Mover');
          return at > all.indexOf('section:in-progress') && at < all.indexOf('section:completed');
        },
        { timeout: 2000 }
      )
      .toBe(true);
  });

  test('a created item appears and a deleted one goes within 2 s', async ({ page, lif }) => {
    await lif.create('Anchor', { status: 'todo', type: 'task' });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Anchor/ })).toBeVisible();
    const id = lif.run(['create', '--json', 'Newcomer', '-t', 'task', '-s', 'todo']).match(/"id":\s*"([^"]+)"/)![1];
    await expect(page.getByRole('row', { name: /Newcomer/ })).toBeVisible({ timeout: 2000 });
    lif.run(['delete', '-f', id]);
    await expect(page.getByRole('row', { name: /Newcomer/ })).toHaveCount(0, { timeout: 2000 });
  });

  test('a blocked item carries the mark until its blocker completes', async ({ page, lif }) => {
    const blocker = await lif.create('Blocker', { status: 'todo', type: 'task' });
    const waiting = await lif.create('Waiting', { status: 'todo', type: 'task' });
    // Desk: the Blocked column. Phone: the column is hidden and the status cell carries the glyph.
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('row', { name: /Waiting/ })).toBeVisible();
    await expect(page.getByTestId('blocked')).toHaveCount(0);

    lif.run(['update', waiting, '--blocked-by', blocker]);
    await expect(markOf(page, 'Waiting')).toBeVisible({ timeout: 2000 });
    await expect(page.getByTestId('blocked')).toHaveCount(1);

    lif.run(['update', blocker, '--status', 'completed']);
    await expect(page.getByTestId('blocked')).toHaveCount(0, { timeout: 2000 });
  });

  test('200 file writes in one batch keep the table responsive and cost few blocked-set requests', { tag: '@timing' }, async ({ page, lif }) => {
    lif.writeItems(2000);
    await lif.waitCount(2000);
    await instrument(page);
    let blockedRequests = 0;
    page.on('request', (req) => {
      if (req.postData()?.includes('"operationName":"BlockedIds"')) blockedRequests++;
    });
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('status').filter({ hasText: /2000 items/ })).toBeVisible();
    const before = blockedRequests;

    lif.writeItems(200, 2000);
    await expect(page.getByRole('status').filter({ hasText: /2200 items/ })).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(300);

    const frames = await page.evaluate(() => (window as unknown as { __loaf: { duration: number }[] }).__loaf);
    const worst = Math.max(0, ...frames.map((f) => f.duration));
    console.log(`200 writes: worst long frame ${worst.toFixed(0)} ms, blocked-set requests ${blockedRequests - before}`);
    expect(worst).toBeLessThan(100);
    expect(blockedRequests - before).toBeLessThanOrEqual(4);
  });

  test('the blocked-set query at 6,000 items', { tag: '@timing' }, async ({ page, lif }, testInfo) => {
    const ids = lif.writeItems(6000);
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    // 300 items blocked by the first one.
    for (let n = 0; n < 300; n++) {
      const id = `${ids[0].replace(/n\d+$/, '')}b${String(n).padStart(5, '0')}`;
      writeFileSync(
        join(lif.lifPath, `${id}--blocked-${n}.md`),
        `---\n# ${id}\ntitle: Blocked ${n}\nstatus: todo\ntype: task\nblocked_by:\n    - ${ids[0]}\ncreated_at: ${now}\nupdated_at: ${now}\n---\n\nbody\n`
      );
    }
    await lif.waitCount(6300);
    await page.goto(`${lif.baseURL}/items`);
    await expect(page.getByRole('status').filter({ hasText: /6300 items/ })).toBeVisible();
    const ms = await page.evaluate(async () => {
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t = performance.now();
        const res = await fetch(new URL('api/graphql', document.baseURI), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: '{ items(filter: { isBlocked: true }) { id } }' })
        });
        const json = await res.json();
        if (json.data.items.length !== 300) throw new Error(`blocked ${json.data.items.length}`);
        times.push(performance.now() - t);
      }
      return times;
    });
    const median = [...ms].sort((a, b) => a - b)[2];
    console.log(`isBlocked query at 6,300 items (300 blocked): median ${median.toFixed(0)} ms of ${ms.map((m) => m.toFixed(0)).join(', ')}`);
    testInfo.annotations.push({ type: 'blocked-query-ms', description: median.toFixed(0) });
    await expect(page.getByTestId('blocked').first()).toBeVisible();
  });
});
