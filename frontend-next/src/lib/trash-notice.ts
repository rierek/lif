/** The window event that opens the Undo notice of the items page. A test can dispatch it too. */
export const TRASHED_EVENT = 'lif:trashed';

export interface TrashedNotice {
  id: string;
  title: string;
}

/** Opens the Undo notice 'Moved <title> to the trash.' on the items page. Call it after a delete went through. */
export function showTrashed(item: TrashedNotice): void {
  window.dispatchEvent(new CustomEvent<TrashedNotice>(TRASHED_EVENT, { detail: { id: item.id, title: item.title } }));
}
