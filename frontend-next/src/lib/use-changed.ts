import { useState } from 'react';

/** Rows the section shows before "Show N more", and at most after it. */
export const SHOWN = 5;
const MOST = 100;

/**
 * Which of the changed items show, newest first. While the pointer or the focus is in the section (`hold`) its rows stay as
 * they are: new ones wait and only the count grows, as agents write often.
 */
export function useShownChanges(ids: readonly string[]) {
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const newest = ids.slice(0, open ? MOST : SHOWN);
  const present = new Set(ids);
  const shown = held ? held.filter((id) => present.has(id)) : newest;
  return {
    shown,
    open,
    showAll: () => {
      setOpen(true);
      if (held) setHeld(ids.slice(0, MOST));
    },
    hold: (on: boolean) => setHeld((last) => (on ? (last ?? newest) : null)),
    /** The list holds more than the section ever shows. */
    over: ids.length > MOST ? `The ${MOST} newest of ${ids.length}.` : undefined
  };
}
