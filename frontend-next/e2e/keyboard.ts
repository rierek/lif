import type { Page } from '@playwright/test';

/** How far iOS Safari pans the page up for a focused field (measured in its simulator, iOS 26.5). */
const PAN = 157;

interface Keyboard {
  /** How far the page is panned up; never more than the keyboard is high. */
  pan?: number;
  /** Where client rects count from: the top of the layout viewport (the standard), or of what shows (iOS Safari 26, panned). */
  rects?: 'layout' | 'visible';
}

/**
 * The on-screen keyboard as iOS Safari shows it: the layout viewport keeps its height, the visual viewport loses the keyboard, the
 * page is panned up, and with `rects: 'visible'` `window.innerHeight` loses what was panned. To be called before the page loads. The returned function raises
 * the keyboard to a height (0: it is gone) and answers with the part of the layout viewport that still shows.
 */
export async function onScreenKeyboard(page: Page) {
  await page.addInitScript(() => {
    const viewport = window.visualViewport!;
    const whole = () => document.documentElement.clientHeight;
    let covered = 0;
    let pan = 0;
    let shift = 0;
    Object.defineProperty(viewport, 'height', { get: () => whole() - covered });
    Object.defineProperty(viewport, 'offsetTop', { get: () => pan });
    // A browser that counts client rects from the visible top takes the pan off this too; CodeMirror compares the two.
    Object.defineProperty(window, 'innerHeight', { get: () => whole() - shift });
    const moved = (rect: DOMRect) => new DOMRect(rect.x, rect.y - shift, rect.width, rect.height);
    for (const proto of [Element.prototype, Range.prototype]) {
      const one = proto.getBoundingClientRect;
      const all = proto.getClientRects;
      proto.getBoundingClientRect = function (this: Element & Range) {
        return shift ? moved(one.call(this)) : one.call(this);
      };
      proto.getClientRects = function (this: Element & Range) {
        return shift ? (Array.from(all.call(this), moved) as unknown as DOMRectList) : all.call(this);
      };
    }
    Object.assign(window, {
      keyboard: (height: number, panned: number, visible: boolean) => {
        covered = height;
        pan = Math.min(height, panned);
        shift = visible ? pan : 0;
        viewport.dispatchEvent(new Event('resize'));
        viewport.dispatchEvent(new Event('scroll'));
        return { top: pan, bottom: whole() - covered + pan };
      }
    });
  });
  type Raise = (height: number, pan: number, visible: boolean) => { top: number; bottom: number };
  return (height: number, { pan = PAN, rects = 'layout' }: Keyboard = {}) =>
    page.evaluate(([h, p, v]) => (window as unknown as { keyboard: Raise }).keyboard(h, p, v), [height, pan, rects === 'visible'] as const);
}
