import { useSyncExternalStore } from 'react';

/** The shell breakpoint `md`: from here on the item drawer docks beside the list, under it the drawer is modal. */
const DESK = '(min-width: 768px)';

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(DESK);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

export const useDesk = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(DESK).matches);
