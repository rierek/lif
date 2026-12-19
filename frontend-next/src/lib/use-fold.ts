import { useState } from 'react';

/**
 * Which containers of a tree are open. Until a person folds or unfolds one, `initial` decides (it may change as the data loads);
 * the first change takes it over. While `locked` (a filter is set) the filter decides what is open, so a fold changes nothing.
 */
export function useFold(initial: ReadonlySet<string>, locked: boolean) {
  const [touched, setTouched] = useState<ReadonlySet<string> | null>(null);
  const expanded = touched ?? initial;
  const setOpen = (key: string, on: boolean) => {
    if (locked || expanded.has(key) === on) return;
    setTouched((prev) => {
      const next = new Set(prev ?? initial);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  };
  /** Open these containers at once (the line picker reveals a node). */
  const openAll = (keys: Iterable<string>) => setTouched((prev) => new Set([...(prev ?? initial), ...keys]));
  return { expanded, setOpen, openAll };
}
