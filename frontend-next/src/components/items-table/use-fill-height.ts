import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/** The least a table scrolls in, so a tall facet bar never leaves it a sliver. */
const LEAST = 192;

const paddingBelow = (el: Element) => parseFloat(getComputedStyle(el).paddingBottom) || 0;

/**
 * The room from the top of `el` to the end of the page's main area: the window height, less the top, the bottom padding of `main` and
 * that of its column (on a phone the room of the bottom bar, which lies over the page); `least` at the least.
 */
function roomBelow(el: HTMLElement, least = LEAST): number {
  const main = el.closest('main');
  const reserve = main ? paddingBelow(main) + paddingBelow(main.parentElement!) : paddingBelow(document.body);
  const top = el.getBoundingClientRect().top + window.scrollY;
  return Math.max(least, Math.floor(window.innerHeight - top - reserve));
}

/**
 * The `maxHeight` that lets the table's scroll box (the parent of its grid inside `root`) end where the page's main
 * area ends: the window height, less the box's top and less the padding under `main`. `fallback` holds until the box is drawn.
 * It re-measures after every render and on window resize; a box that grows the page cannot change its own top.
 */
export function useFillHeight(root: RefObject<HTMLElement | null>, fallback: string): string {
  const [px, setPx] = useState<number | null>(null);
  const fit = useCallback(() => {
    const box = root.current?.querySelector('[role="grid"]')?.parentElement;
    if (box) setPx(roomBelow(box as HTMLElement));
  }, [root]);
  useLayoutEffect(fit);
  useEffect(() => {
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);
  return px === null ? fallback : `${px}px`;
}

/** The height from the top of `el` (the column of the drawer) to the end of the main area, so a panel in it ends inside the window. `null` until `el` is drawn. */
export function useRoomBelow(el: HTMLElement | null, least?: number): string | null {
  const [px, setPx] = useState<number | null>(null);
  const fit = useCallback(() => {
    if (el) setPx(roomBelow(el, least));
  }, [el, least]);
  useLayoutEffect(fit);
  useEffect(() => {
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);
  return px === null ? null : `${px}px`;
}
