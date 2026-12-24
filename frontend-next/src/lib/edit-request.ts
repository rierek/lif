/** The command palette asks the items page for the edit form of an item; the page takes it, also when it opens only now. */
let wanted: string | null = null;
let take: ((id: string) => void) | undefined;

export function requestEdit(id: string): void {
  if (take) take(id);
  else wanted = id;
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
