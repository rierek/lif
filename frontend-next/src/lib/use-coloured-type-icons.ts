import { useSyncExternalStore } from 'react';

/** The key of the stored choice in the browser's local storage. */
export const COLOURED_TYPE_ICONS_KEY = 'lif.coloured-type-icons';

type Choice = 'on' | 'off';

// A choice the storage refuses holds for the open page.
let kept: Choice | null = null;
const listeners = new Set<() => void>();

function read(): boolean {
  if (kept) return kept === 'on';
  try {
    return window.localStorage.getItem(COLOURED_TYPE_ICONS_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Store the choice (per browser) and tell every TypeGlyph at once. */
export function setColouredTypeIcons(coloured: boolean): void {
  const choice: Choice = coloured ? 'on' : 'off';
  try {
    window.localStorage.setItem(COLOURED_TYPE_ICONS_KEY, choice);
    kept = null;
  } catch {
    kept = choice;
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COLOURED_TYPE_ICONS_KEY) onChange();
  };
  listeners.add(onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** Whether type icons show the colour of their type (default) or the text colour; the choice follows this tab and other tabs. */
export function useColouredTypeIcons(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
