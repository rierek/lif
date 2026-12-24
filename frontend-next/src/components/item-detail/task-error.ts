import { useEffect, useSyncExternalStore } from 'react';
import { addNotice } from '@/lib/notices';

// Why a tick was taken back, per item. It outlives the read view that ticked: the person may have opened the form or another item
// before the answer came. The next tick of the item clears it.
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** The items on screen: one entry per sheet that shows one. */
const onScreen: string[] = [];

/** `title`: the item by name, for the message of the app when no sheet shows the item. */
export function setTaskError(id: string, message?: string, title = id): void {
  if (message === undefined) errors.delete(id);
  else {
    errors.set(id, message);
    if (!onScreen.includes(id)) addNotice(`“${title}”: ${message}`);
  }
  listeners.forEach((listener) => listener());
}

/** The message of the item. `shows`: the caller has the item on screen and tells the message itself. */
export function useTaskError(id: string, shows = false): string | undefined {
  useEffect(() => {
    if (!shows) return;
    onScreen.push(id);
    return () => void onScreen.splice(onScreen.indexOf(id), 1);
  }, [id, shows]);
  return useSyncExternalStore(subscribe, () => errors.get(id));
}
