import { useEffect, useState } from 'react';
import { fetchItemIds, FilterRefused, type FetchIds } from './item-ids';
import { useConnectionState } from './use-items';

/** The wait after the last key before the server is asked. */
const PAUSE_MS = 200;

export interface ItemSearch {
  /** The text of this answer; while it differs from the asked one, the answer is outstanding. */
  text: string;
  /** The hits of that text in the order of the server. */
  ids: readonly string[];
  /** Why there are none: the server cannot read the text, or did not answer. */
  error?: string;
  /** Ask again, after no answer came. */
  retry?: () => void;
}

const NONE: ItemSearch = { text: '', ids: [] };

/** The server search for `query`, asked once after a pause; `''` asks nothing. A lost connection asks again when it is back. */
export function useItemSearch(query: string, fetchIds: FetchIds = fetchItemIds): ItemSearch {
  const [answer, setAnswer] = useState(NONE);
  const [attempt, setAttempt] = useState(0);
  const live = useConnectionState() === 'live';
  useEffect(() => {
    if (query === '') return setAnswer(NONE);
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetchIds({ search: query }, abort.signal).then(
        (ids) => !abort.signal.aborted && setAnswer({ text: query, ids }),
        (error: Error) => {
          if (abort.signal.aborted) return;
          if (error instanceof FilterRefused) return setAnswer({ text: query, ids: [], error: `The search cannot read this text: ${error.message}` });
          setAnswer({
            text: query,
            ids: [],
            error: live ? 'The server did not answer.' : 'The server did not answer. The search runs again when the connection is back.',
            retry: () => {
              setAnswer(NONE);
              setAttempt((count) => count + 1);
            }
          });
        }
      );
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query, fetchIds, live, attempt]);
  return answer;
}
