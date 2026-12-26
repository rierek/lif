/**
 * The command palette and the notice of unsaved text ask the items page for the edit form of an item, or (by the id of its copy) for its
 * Complete or Scrap dialog; the page takes it, also when it opens only now.
 */
let wanted: string | null = null;
let take: ((id: string) => void) | undefined;

/** Answers whether the items page is there to take it; else it waits for that page. */
export function requestEdit(id: string): boolean {
  if (take) take(id);
  else wanted = id;
  return take !== undefined;
}

/** The items page: `edit` opens the form. Returns the stop function. */
export function onEditRequest(edit: (id: string) => void): () => void {
  take = edit;
  if (wanted) edit(wanted);
  wanted = null;
  return () => {
    take = undefined;
  };
}
