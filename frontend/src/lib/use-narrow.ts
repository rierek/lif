import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { PHONE_ONLY, TABLET_REM } from './breakpoints';

/** A width of the items area below this is narrow: the tablet breakpoint (Tailwind's `md`). */
const NARROW_REM = TABLET_REM;
const PHONE = PHONE_ONLY;

/**
 * True while `area` is narrower than 48rem: a phone, or a desk window whose list shares the row with the docked drawer. Follows a resize
 * of the area itself, so the columns that fit are the columns of the room the list has. Until `area` is drawn, the window decides.
 * `below` is the width in rem under which the area counts as narrow.
 */
export function useNarrowArea(area: HTMLElement | null, below = NARROW_REM): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(PHONE).matches);
  useLayoutEffect(() => {
    if (!area) return;
    const fit = () => setNarrow(area.clientWidth < below * parseFloat(getComputedStyle(document.documentElement).fontSize));
    fit();
    // flushSync: the columns change before the frame is painted, so no frame shows the old set in the new width.
    const watch = new ResizeObserver(() => flushSync(fit));
    watch.observe(area);
    return () => watch.disconnect();
  }, [area, below]);
  return narrow;
}

/** The width of `area` in rem, following a resize; 0 until `area` is drawn. */
export function useWidthRem(area: HTMLElement | null): number {
  const [rem, setRem] = useState(0);
  useLayoutEffect(() => {
    if (!area) return;
    const fit = () => setRem(area.clientWidth / parseFloat(getComputedStyle(document.documentElement).fontSize));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(area);
    return () => watch.disconnect();
  }, [area]);
  return rem;
}
