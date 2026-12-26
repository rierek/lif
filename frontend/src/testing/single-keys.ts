import { setSingleKeys } from '@/lib/single-keys';

const KEY = 'lif.single-keys';

/** For a story's `beforeEach`: store the choice for the story and return the function that puts the stored value back. */
export function storeSingleKeys(on: boolean): () => void {
  const before = window.localStorage.getItem(KEY);
  setSingleKeys(on);
  return () => {
    if (before === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, before);
    // The store listens to this event, which `localStorage` itself raises in other windows only.
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
  };
}
