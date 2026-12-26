import { useEffect, useRef, useState } from 'react';

/** A search answer that comes sooner says nothing; after it the old count gives way to "Searching…". */
const SEARCH_SLOW_MS = 300;
/** Once said, the word stays this long: shorter, it only flickers. */
const SHOWN_MS = 500;

/** True once `waiting` has lasted `SEARCH_SLOW_MS`, and then for `SHOWN_MS` at least. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    const timer = waiting
      ? setTimeout(() => {
          since.current ||= Date.now();
          setSlow(true);
        }, SEARCH_SLOW_MS)
      : setTimeout(() => {
          since.current = 0;
          setSlow(false);
        }, since.current && since.current + SHOWN_MS - Date.now());
    return () => clearTimeout(timer);
  }, [waiting]);
  return slow;
}
