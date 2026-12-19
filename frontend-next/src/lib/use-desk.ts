import { useSyncExternalStore } from 'react';
import { TABLET_UP } from './breakpoints';

/** The breakpoint `md`: from here on the item side sheet docks beside the list, under it the sheet is modal. */
const DESK = TABLET_UP;

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(DESK);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

export const useDesk = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(DESK).matches);
