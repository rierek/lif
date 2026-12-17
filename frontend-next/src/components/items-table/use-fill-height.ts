import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/** The least a table scrolls in, so a tall facet bar never leaves it a sliver. */
const LEAST = 192;

/**
 * The `maxHeight` that lets the table's scroll box (the parent of its grid inside `root`) end where the page's main
 * area ends: the window height, less the box's top and less the bottom padding of `main`. `fallback` holds until the box is drawn.
 * It re-measures after every render and on window resize; a box that grows the page cannot change its own top.
 */
export function useFillHeight(root: RefObject<HTMLElement | null>, fallback: string): string {
  const [px, setPx] = useState<number | null>(null);
  const fit = useCallback(() => {
    const box = root.current?.querySelector('[role="grid"]')?.parentElement;
    if (!box) return;
    const reserve = parseFloat(getComputedStyle(box.closest('main') ?? document.body).paddingBottom) || 0;
    const top = box.getBoundingClientRect().top + window.scrollY;
    setPx(Math.max(LEAST, Math.floor(window.innerHeight - top - reserve)));
  }, [root]);
  useLayoutEffect(fit);
  useEffect(() => {
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);
  return px === null ? fallback : `${px}px`;
}
