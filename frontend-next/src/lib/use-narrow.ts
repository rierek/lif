import { useSyncExternalStore } from 'react';

/** Below the `md` breakpoint (Tailwind: 48rem). */
const QUERY = '(max-width: 47.999rem)';

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

/** True on a phone-width window; follows a resize. */
export const useNarrow = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
