import { useSyncExternalStore } from 'react';

// The breakpoints of the app, in one place: Tailwind's `md` and `lg` (`--breakpoint-md`, `--breakpoint-lg`), so a `md:`
// class, a media query in code and a Storybook viewport agree. The presets size the Storybook viewport tool and the
// Playwright projects.

/** From here on a tablet: the item side sheet docks beside the list. Tailwind `md`. */
export const TABLET_REM = 48;
/** From here on a desktop. Tailwind `lg`. */
export const DESKTOP_REM = 64;

/** The media query of the tablet breakpoint and up. */
export const TABLET_UP = `(min-width: ${TABLET_REM}rem)`;
/** The media query of the desktop breakpoint and up. */
export const DESKTOP_UP = `(min-width: ${DESKTOP_REM}rem)`;
/** The media query under the tablet breakpoint: a phone. */
export const PHONE_ONLY = `(max-width: ${TABLET_REM - 0.001}rem)`;

/** The viewport sizes in px: Phone and Desktop are the Playwright projects, Tablet lies between the breakpoints. */
export const SIZES = {
  phone: { width: 390, height: 844 },
  tablet: { width: 834, height: 1112 },
  desktop: { width: 1280, height: 800 }
} as const;

/** The Storybook viewport presets (`parameters.viewport.options`): Phone, Tablet, Desktop. */
export const VIEWPORTS = {
  phone: { name: 'Phone', type: 'mobile', styles: { width: `${SIZES.phone.width}px`, height: `${SIZES.phone.height}px` } },
  tablet: { name: 'Tablet', type: 'tablet', styles: { width: `${SIZES.tablet.width}px`, height: `${SIZES.tablet.height}px` } },
  desktop: { name: 'Desktop', type: 'desktop', styles: { width: `${SIZES.desktop.width}px`, height: `${SIZES.desktop.height}px` } }
} as const;

/** The width class of the window: under 48rem a phone, 48-64rem a tablet, from 64rem a desktop. */
export type Breakpoint = 'phone' | 'tablet' | 'desktop';

const subscribe = (notify: () => void) => {
  const queries = [window.matchMedia(TABLET_UP), window.matchMedia(DESKTOP_UP)];
  for (const query of queries) query.addEventListener('change', notify);
  return () => {
    for (const query of queries) query.removeEventListener('change', notify);
  };
};
const current = (): Breakpoint => (window.matchMedia(DESKTOP_UP).matches ? 'desktop' : window.matchMedia(TABLET_UP).matches ? 'tablet' : 'phone');

/** The breakpoint of the window, following a resize. The AppShell variant; from `tablet` up the item side sheet docks. */
export const useBreakpoint = (): Breakpoint => useSyncExternalStore(subscribe, current);

/** From here on two sheets of a stack stand side by side beside the list (the list keeps about 22rem beside the navigation). */
export const TWO_SHEETS_REM = 100;
const subscribeWide = (notify: () => void) => {
  const query = window.matchMedia(`(min-width: ${TWO_SHEETS_REM}rem)`);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
/** The window holds two full sheets of a stack beside the list, following a resize. */
export const useTwoSheets = (): boolean => useSyncExternalStore(subscribeWide, () => window.matchMedia(`(min-width: ${TWO_SHEETS_REM}rem)`).matches);
