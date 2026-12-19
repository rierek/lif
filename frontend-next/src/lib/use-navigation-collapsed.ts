import { useCallback, useSyncExternalStore } from 'react';
import type { Breakpoint } from './breakpoints';

/** The key of the stored choice in the browser's local storage. */
export const NAVIGATION_KEY = 'lif.navigation';
/** The id of the navigation column (the aside of AppShell); the toggle names it in `aria-controls`. */
export const NAVIGATION_ID = 'app-navigation';

type Choice = 'collapsed' | 'expanded';

// A choice the storage refuses holds for the open page.
let kept: Choice | null = null;
const listeners = new Set<() => void>();

function read(): Choice | null {
  if (kept) return kept;
  try {
    const value = window.localStorage.getItem(NAVIGATION_KEY);
    return value === 'collapsed' || value === 'expanded' ? value : null;
  } catch {
    return null;
  }
}

function write(choice: Choice): void {
  try {
    window.localStorage.setItem(NAVIGATION_KEY, choice);
    kept = null;
  } catch {
    kept = choice;
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === NAVIGATION_KEY) onChange();
  };
  listeners.add(onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Whether the Sidebar beside the page is collapsed (glyphs only) or expanded. Until the person chooses, the width decides: a
 * desktop expanded, a tablet collapsed. The choice persists per browser and then holds at every width except a phone, which has
 * no navigation beside the page. The Sidebar stays mounted across a toggle, so its toggle keeps the focus.
 */
export function useNavigationCollapsed(variant: Breakpoint): { collapsed: boolean; toggle: () => void } {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const collapsed = stored ? stored === 'collapsed' : variant !== 'desktop';
  const toggle = useCallback(() => write(collapsed ? 'expanded' : 'collapsed'), [collapsed]);
  return { collapsed, toggle };
}
