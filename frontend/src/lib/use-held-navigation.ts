import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { forms, hasUnsaved } from '@/lib/page-check';

/** The part of a location a form stands for, the open items and a new one: going anywhere else leaves it. */
export const formOf = (search: string) => {
  const params = new URLSearchParams(search);
  return [params.get('new'), ...params.getAll('item')].join('\n');
};

type HeldNavigation = {
  /** A form has something to lose: a step that leaves it waits. */
  holding: RefObject<boolean>;
  /** Whether going from one query string to the other leaves what the form is about. */
  leaves: (from: string, to: string) => boolean;
  /** The write of the form that runs, or `null`: a held step goes once it has landed, and stays held when it did not. */
  running: RefObject<Promise<boolean> | null>;
  /** The write a held step waited for failed: the step is off. */
  stayed: () => void;
};

/**
 * Holds a navigation inside the app (Back, another item, a close from the list) while a form has something to lose; closing the tab asks
 * the browser's own question. It answers the way to settle the held step (`true`: go), or `null` while none is held.
 */
export function useHeldNavigation({ holding, leaves, running, stayed }: HeldNavigation): ((go: boolean) => void) | null {
  // The history's own blocker, not `useBlocker`: that hook would put its code into the first load.
  const { history } = useRouter();
  const [answer, setAnswer] = useState<((go: boolean) => void) | null>(null);
  const read = useRef({ leaves, stayed });
  read.current = { leaves, stayed };
  useEffect(() => {
    forms.add(holding);
    const unblock = history.block({
      blockerFn: ({ currentLocation, nextLocation }) => {
        if (!holding.current || !read.current.leaves(currentLocation.search, nextLocation.search)) return false;
        // `true` holds the navigation.
        return new Promise<boolean>((resolve) => {
          let held = true;
          const settle = (go: boolean) => {
            if (!held) return;
            held = false;
            setAnswer(null);
            resolve(!go);
          };
          setAnswer(() => settle);
          // A write runs: the step goes once it has landed, and is held when it did not.
          void running.current?.then((done) => {
            if (held && !done) read.current.stayed();
            settle(done);
          });
        });
      },
      // `hasUnsaved` is false once the person gave the text up.
      enableBeforeUnload: () => holding.current! && hasUnsaved()
    });
    return () => {
      forms.delete(holding);
      unblock();
    };
  }, [history, holding, running]);
  return answer;
}
