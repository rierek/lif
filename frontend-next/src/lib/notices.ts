import { useSyncExternalStore } from 'react';

// What the person did not ask for and can see nowhere else: the answer to a save or a tick they have left behind. It lives outside
// the pages, so it is told on whatever page is open; the root route shows it in the message region of the app.

export interface Notice {
  id: number;
  text: string;
}

let notices: readonly Notice[] = [];
let last = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const set = (next: readonly Notice[]) => {
  notices = next;
  listeners.forEach((listener) => listener());
};

export const addNotice = (text: string): void => set([...notices, { id: ++last, text }]);
export const dropNotice = (id: number): void => set(notices.filter((notice) => notice.id !== id));
export const useNotices = (): readonly Notice[] => useSyncExternalStore(subscribe, () => notices);
