import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { test, expect } from './app';

// The frame guard of the Waves board (beans-hr5l): 300 cards and 360 arrows, panned and zoomed with 300 wheel inputs at 60 Hz,
// judged by the compositor trace (spike beans-93ge: requestAnimationFrame alone does not prove it).

const CARDS = 300;
const TALL = 30;

/** One root with 300 children in ten columns of 30, each waiting for one of the column before, every third for two. */
function writeBoard(lifPath: string): string {
  const file = (id: string, lines: string) =>
    writeFileSync(join(lifPath, `${id}--x.md`), `---\n# ${id}\n${lines}status: todo\ncreated_at: 2026-12-01T09:00:00Z\nupdated_at: 2026-12-01T09:00:00Z\n---\n`);
  const id = (at: number) => `demo-b${String(at).padStart(3, '0')}`;
  file('demo-big', 'title: A very large plan\ntype: epic\n');
  for (let at = 0; at < CARDS; at++) {
    const before = at - TALL;
    const blockers = before < 0 ? [] : [id(before), ...(at % 3 === 0 && before % TALL < TALL - 1 ? [id(before + 1)] : [])];
    file(id(at), `title: Step ${at + 1} of the very large plan\ntype: task\nparent: demo-big\norder: a${String(at).padStart(4, '0')}\n${blockers.length ? `blocked_by:\n${blockers.map((b) => `    - ${b}`).join('\n')}\n` : ''}`);
  }
  return 'demo-big';
}

interface TraceEvent {
  name: string;
  ph: string;
  ts: number;
  args?: { chrome_frame_reporter?: { state?: string }; frame_reporter?: { state?: string } };
}

/** Sends 300 wheel inputs 16.7 ms apart and reads what the compositor did with the frames. */
async function drive(browser: Browser, page: Page, step: (at: number) => [number, number]) {
  await browser.startTracing(page, { categories: ['cc', 'benchmark', 'disabled-by-default-devtools.timeline.frame'] });
  const start = Date.now();
  const sent: Promise<void>[] = [];
  for (let at = 0; at < 300; at++) {
    await page.waitForTimeout(Math.max(0, start + at * (1000 / 60) - Date.now()));
    sent.push(page.mouse.wheel(...step(at)));
  }
  await Promise.all(sent);
  const trace = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: TraceEvent[] };
  const drawn = trace.traceEvents.filter((event) => event.name === 'DrawFrame').map((event) => event.ts).sort((a, b) => a - b);
  const states = trace.traceEvents.flatMap((event) => (event.name === 'PipelineReporter' ? [(event.args?.chrome_frame_reporter ?? event.args?.frame_reporter)?.state ?? []] : [])).flat();
  return {
    drawn: drawn.length,
    dropped: states.filter((state) => state === 'STATE_DROPPED').length,
    longestMs: Math.max(...drawn.slice(1).map((ts, i) => (ts - drawn[i]!) / 1000))
  };
}

test.describe('waves frames', () => {
  test('pan and zoom over 300 cards drop at most 3 of 300 frames and none takes 50 ms', { tag: '@timing' }, async ({ browser, lif, app, page }, testInfo) => {
    test.setTimeout(90_000);
    const root = writeBoard(lif.lifPath);
    await lif.waitCount(CARDS + 1);
    await app.goto(`/items?view=waves&scope=${root}`);
    await expect(page.locator('[data-wave-card]')).toHaveCount(CARDS);
    await expect(page.locator('.react-flow__edge')).toHaveCount(360);
    await page.waitForLoadState('networkidle');
    await page.getByTestId('wave-canvas').hover();

    // Down and right for the first half, back for the second.
    const pan = await drive(browser, page, (at) => (at < 150 ? [12, 14] : [-12, -14]));
    await page.keyboard.down('Control');
    const zoom = await drive(browser, page, (at) => [0, Math.floor(at / 50) % 2 ? -8 : 8]);
    await page.keyboard.up('Control');

    await testInfo.attach('frames', { body: JSON.stringify({ pan, zoom }), contentType: 'application/json' });
    console.log(JSON.stringify({ pan, zoom }));
    for (const run of [pan, zoom]) {
      expect(run.drawn).toBeGreaterThan(250);
      expect(run.dropped).toBeLessThanOrEqual(3);
      expect(run.longestMs).toBeLessThanOrEqual(50);
    }
  });
});
