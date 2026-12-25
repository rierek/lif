import { useEffect, useSyncExternalStore } from 'react';
import { addNotice } from '@/lib/notices';

// Why a tick was taken back, per item. It outlives the read view that ticked: the person may have opened the form or another item
// before the answer came. The next tick of the item clears it, and so does a change of its text, which makes it stale.
export interface TaskError {
  message: string;
  /** The version of the item the tick was made on. */
  from: string;
  /** The text the message is about; without it the text of the first version after `from` (a conflict: not read yet). */
  body?: string;
}
const errors = new Map<string, TaskError>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** The items on screen: one entry per sheet that shows one. */
const onScreen: string[] = [];

const changed = () => listeners.forEach((listener) => listener());

/** `title`: the item by name, for the message of the app when no sheet shows the item. Without `error` the message goes. */
export function setTaskError(id: string, error?: TaskError, title = id): void {
  if (!error) errors.delete(id);
  else {
    errors.set(id, error);
    if (!onScreen.includes(id)) addNotice(`“${title}”: ${error.message}`);
  }
  changed();
}

/** The item as read from the server: a text the message is not about ends it. */
export function seeTaskText({ id, body, etag }: { id: string; body: string; etag: string }): void {
  const error = errors.get(id);
  if (!error) return;
  if (error.body === undefined) {
    if (etag !== error.from) errors.set(id, { ...error, body });
  } else if (body !== error.body) {
    errors.delete(id);
    changed();
  }
}

export const taskError = (id: string): string | undefined => errors.get(id)?.message;

/** The message of the item. `shows`: the caller has the item on screen and tells the message itself. */
export function useTaskError(id: string, shows = false): string | undefined {
  useEffect(() => {
    if (!shows) return;
    onScreen.push(id);
    return () => void onScreen.splice(onScreen.indexOf(id), 1);
  }, [id, shows]);
  return useSyncExternalStore(subscribe, () => taskError(id));
}
