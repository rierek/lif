import { COLOURED_TYPE_ICONS_KEY, setColouredTypeIcons } from '@/lib/use-coloured-type-icons';

/**
 * For a story's `beforeEach`: store the choice for the story and return the function that puts the stored value back
 * (or removes it, as it was) and tells every TypeGlyph, so no story leaks the choice into the next.
 */
export function storeColouredTypeIcons(coloured: boolean): () => void {
  const before = window.localStorage.getItem(COLOURED_TYPE_ICONS_KEY);
  setColouredTypeIcons(coloured);
  return () => {
    if (before === null) window.localStorage.removeItem(COLOURED_TYPE_ICONS_KEY);
    else window.localStorage.setItem(COLOURED_TYPE_ICONS_KEY, before);
    // The store listens to this event, which `localStorage` itself raises in other windows only.
    window.dispatchEvent(new StorageEvent('storage', { key: COLOURED_TYPE_ICONS_KEY }));
  };
}
