// The parts of the title line that load on demand. In one place, so that the menu can put them in place before it opens: a part that
// is still to be drawn leaves the keys to the page.
import { lazyPart } from '@/lib/lazy-part';

export const SavedViewActions = lazyPart(() => import('./saved-view-actions').then((m) => m.SavedViewActions));
export const SavedViewNameBox = lazyPart(() => import('./saved-view-name-box').then((m) => m.SavedViewNameBox));
