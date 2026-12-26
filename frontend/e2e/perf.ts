import type { Browser, Page } from '@playwright/test';
import { observeLoaf } from '../scripts/harness.mjs';

// Measurement hooks in the page, installed before the app runs:
// - `window.__loaf`: long animation frames (start, duration);
// - `window.__longtasks`: long tasks (main-thread tasks of 50 ms or more);
// - mark `lif:first-row`: the first table row reached the DOM;
// - `window.__gaps`: the largest gap between two 10 ms timer ticks (input would wait that long).
export async function instrument(page: Page) {
  await page.addInitScript(observeLoaf);
  await page.addInitScript(() => {
    const w = window as unknown as { __longtasks: number[]; __gaps: number[] };
    w.__gaps = [];
    w.__longtasks = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__longtasks.push(e.duration))).observe({ type: 'longtask', buffered: true });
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

export const mark = (page: Page, name: string) =>
  page.evaluate((n) => performance.getEntriesByName(n).at(-1)?.startTime ?? null, name);

interface TraceEvent {
  name: string;
  ts: number;
  args?: { chrome_frame_reporter?: { state?: string }; frame_reporter?: { state?: string } };
}

/** Sends 300 inputs 16.7 ms apart and reads what the compositor did with the frames. */
export async function frames(browser: Browser, page: Page, input: (at: number) => Promise<void>) {
  await browser.startTracing(page, { categories: ['cc', 'benchmark', 'disabled-by-default-devtools.timeline.frame'] });
  const start = Date.now();
  const sent: Promise<void>[] = [];
  for (let at = 0; at < 300; at++) {
    await page.waitForTimeout(Math.max(0, start + at * (1000 / 60) - Date.now()));
    sent.push(input(at));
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
