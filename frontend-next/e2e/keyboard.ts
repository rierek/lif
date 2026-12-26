import type { Page } from '@playwright/test';

/**
 * iOS and Android shrink the visual viewport only when the on-screen keyboard is up: the test says how high the keyboard is. To be
 * called before the page loads; the returned function raises it (0: it is gone).
 */
export async function onScreenKeyboard(page: Page) {
  await page.addInitScript(() => {
    const viewport = window.visualViewport!;
    let covered = 0;
    Object.defineProperty(viewport, 'height', { get: () => window.innerHeight - covered });
    Object.assign(window, { keyboard: (height: number) => ((covered = height), viewport.dispatchEvent(new Event('resize'))) });
  });
  return (height: number) => page.evaluate((h) => (window as unknown as { keyboard: (h: number) => void }).keyboard(h), height);
}
