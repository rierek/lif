import { cn } from '@/lib/utils';

/** A button row of the Sidebar's icon column: 44 px high, 14 px inside the 6 px column padding (a 44 px target even collapsed), so the glyph's centre is 28 px from the edge in both states (the NavigationList links share these numbers). */
export const NAVIGATION_ROW = 'h-11 w-full justify-start gap-3 px-3.5';

/** The focus ring of a link that is a row of the navigation: the ring of the buttons. */
export const ROW_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/** The class of a name beside a glyph: it fades with the width change of the Sidebar (the same motion tokens) and, collapsed, stays in the DOM as the accessible name. */
export function navigationName(collapsed: boolean): string {
  return cn('truncate transition-opacity duration-(--motion-open) ease-(--ease-out-expo)', collapsed && 'opacity-0');
}
