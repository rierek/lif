import { useCallback, useSyncExternalStore } from 'react';
import type { Breakpoint } from './breakpoints';
import { storedChoice } from './stored-choice';

/** The key of the stored choice in the browser's local storage. */
export const NAVIGATION_KEY = 'lif.navigation';
/** The id of the navigation column (the aside of AppShell); the toggle names it in `aria-controls`. */
export const NAVIGATION_ID = 'app-navigation';

const choice = storedChoice(NAVIGATION_KEY, ['collapsed', 'expanded']);

/**
 * Whether the Sidebar beside the page is collapsed (glyphs only) or expanded. Until the person chooses, the width decides: a
 * desktop expanded, a tablet collapsed. The choice persists per browser and then holds at every width except a phone, which has
 * no navigation beside the page. The Sidebar stays mounted across a toggle, so its toggle keeps the focus.
 */
export function useNavigationCollapsed(variant: Breakpoint): { collapsed: boolean; toggle: () => void } {
  const stored = useSyncExternalStore(choice.subscribe, choice.read, () => null);
  const collapsed = stored ? stored === 'collapsed' : variant !== 'desktop';
  const toggle = useCallback(() => choice.write(collapsed ? 'expanded' : 'collapsed'), [collapsed]);
  return { collapsed, toggle };
}
