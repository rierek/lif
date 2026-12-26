import { useEffect, useState } from 'react';

/** A search answer that comes sooner says nothing; after it the old count gives way to "Searching…". */
const SEARCH_SLOW_MS = 300;

/** True once `waiting` has lasted `SEARCH_SLOW_MS`. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), SEARCH_SLOW_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waiting && slow;
}
