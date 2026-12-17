import type { Page } from '@playwright/test';

// Measurement hooks in the page, installed before the app runs:
// - `window.__loaf`: long animation frames (start, duration);
// - `window.__longtasks`: long tasks (main-thread tasks of 50 ms or more);
// - mark `lif:first-row`: the first table row reached the DOM;
// - `window.__gaps`: the largest gap between two 10 ms timer ticks (input would wait that long).
export async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __loaf: { start: number; duration: number }[]; __longtasks: number[]; __gaps: number[] };
    w.__loaf = [];
    w.__gaps = [];
    w.__longtasks = [];
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__longtasks.push(e.duration))).observe({ type: 'longtask', buffered: true });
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

export const mark = (page: Page, name: string) =>
  page.evaluate((n) => performance.getEntriesByName(n).at(-1)?.startTime ?? null, name);
