import { useSyncExternalStore } from 'react';

// Why a tick was taken back, per item. It outlives the read view that ticked: the person may have opened the form or another item
// before the answer came. The next tick of the item clears it.
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function setTaskError(id: string, message?: string): void {
  if (message === undefined) errors.delete(id);
  else errors.set(id, message);
  listeners.forEach((listener) => listener());
}

export const useTaskError = (id: string): string | undefined => useSyncExternalStore(subscribe, () => errors.get(id));
