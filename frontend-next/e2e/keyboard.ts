import type { Page } from '@playwright/test';

/** How far iOS Safari pans the page up for a focused field (measured in its simulator, iOS 26.5). */
const PAN = 157;

/**
 * The on-screen keyboard as iOS Safari shows it: the layout viewport keeps its height, the visual viewport loses the keyboard, the
 * page is panned up and `window.innerHeight` loses what was panned. To be called before the page loads. The returned function raises
 * the keyboard to a height (0: it is gone) and answers with the part of the layout viewport that still shows.
 */
export async function onScreenKeyboard(page: Page) {
  await page.addInitScript(() => {
    const viewport = window.visualViewport!;
    const whole = () => document.documentElement.clientHeight;
    let covered = 0;
    let pan = 0;
    Object.defineProperty(viewport, 'height', { get: () => whole() - covered });
    Object.defineProperty(viewport, 'offsetTop', { get: () => pan });
    Object.defineProperty(window, 'innerHeight', { get: () => whole() - pan });
    Object.assign(window, {
      keyboard: (height: number, panned: number) => {
        covered = height;
        pan = Math.min(height, panned);
        viewport.dispatchEvent(new Event('resize'));
        viewport.dispatchEvent(new Event('scroll'));
        return { top: pan, bottom: whole() - covered + pan };
      }
    });
  });
  return (height: number) => page.evaluate(([h, p]) => (window as unknown as { keyboard: (h: number, p: number) => { top: number; bottom: number } }).keyboard(h, p), [height, PAN] as const);
}
