import { useState } from 'react';

/**
 * Which containers of a tree are open. Until a person folds or unfolds one, `initial` decides (it may change as the data loads);
 * the first change takes it over. While `locked` (a filter is set) the filter decides what is open, so a fold of a person
 * (`setOpen`) changes nothing. `setMany` also holds then and shows once the filter is gone: the way to a scoped element.
 */
export function useFold(initial: ReadonlySet<string>, locked: boolean) {
  const [touched, setTouched] = useState<ReadonlySet<string> | null>(null);
  const expanded = touched ?? initial;
  const setMany = (keys: readonly string[], on: boolean) => {
    if (keys.every((key) => expanded.has(key) === on)) return;
    setTouched((prev) => {
      const next = new Set(prev ?? initial);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };
  const setOpen = (key: string, on: boolean) => {
    if (!locked) setMany([key], on);
  };
  return { expanded, setOpen, setMany };
}
