import { useState } from 'react';

/**
 * Which containers of a tree are open. Until a person folds or unfolds one, `initial` decides (it may change as the data loads);
 * the first change takes it over. While `locked` (a filter is set) the filter decides what is open, so a fold changes nothing.
 */
export function useFold(initial: ReadonlySet<string>, locked: boolean) {
  const [touched, setTouched] = useState<ReadonlySet<string> | null>(null);
  const expanded = touched ?? initial;
  const setMany = (keys: readonly string[], on: boolean) => {
    if (locked || keys.every((key) => expanded.has(key) === on)) return;
    setTouched((prev) => {
      const next = new Set(prev ?? initial);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };
  const setOpen = (key: string, on: boolean) => setMany([key], on);
  return { expanded, setOpen, setMany };
}
