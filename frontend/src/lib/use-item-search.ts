import { useEffect, useState } from 'react';
import type { ItemFilter } from '@/graphql/writes/generated';
import { fetchItemIds, FilterRefused, type FetchIds } from './item-ids';
import { useConnectionState } from './use-items';

/** The wait after the last key before the server is asked. */
const PAUSE_MS = 200;

export interface ItemSearch {
  /** The filter of this answer as JSON; while it differs from the asked one (`searchKey`), the answer is outstanding. */
  key: string;
  /** The search text of this answer. */
  text: string;
  /** The hits of that text in the order of the server. */
  ids: readonly string[];
  /** Why there are none: the server cannot read the text, or did not answer. */
  error?: string;
  /** Ask again, after no answer came. */
  retry?: () => void;
}

const NONE: ItemSearch = { key: '', text: '', ids: [] };

export const searchKey = (filter: ItemFilter | undefined) => (filter ? JSON.stringify(filter) : '');

/** The server search for `filter`, asked once, a text after a pause; none asks nothing. A lost connection asks again when it is back. */
export function useItemSearch(filter: ItemFilter | undefined, fetchIds: FetchIds = fetchItemIds): ItemSearch {
  const [answer, setAnswer] = useState(NONE);
  const [attempt, setAttempt] = useState(0);
  const live = useConnectionState() === 'live';
  const key = searchKey(filter);
  useEffect(() => {
    if (!key) return setAnswer(NONE);
    const asked = JSON.parse(key) as ItemFilter;
    const about = { key, text: asked.search ?? '' };
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetchIds(asked, abort.signal).then(
        (ids) => !abort.signal.aborted && setAnswer({ ...about, ids }),
        (error: Error) => {
          if (abort.signal.aborted) return;
          if (error instanceof FilterRefused) return setAnswer({ ...about, ids: [], error: 'The search did not run. Reload the page to try again.' });
          setAnswer({
            ...about,
            ids: [],
            error: live ? 'The server did not answer.' : 'The server did not answer. The search runs again when the connection is back.',
            retry: () => {
              setAnswer(NONE);
              setAttempt((count) => count + 1);
            }
          });
        }
      );
    }, asked.search ? PAUSE_MS : 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [key, fetchIds, live, attempt]);
  return answer;
}
