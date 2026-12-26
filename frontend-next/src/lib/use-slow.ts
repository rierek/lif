import { useEffect, useState } from 'react';

/** A wait shorter than this says nothing (`LoadingNote`, the search): what was asked for only appears. */
export const SLOW_MS = 1000;

/** True once `waiting` has lasted `SLOW_MS`. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return waiting && slow;
}
