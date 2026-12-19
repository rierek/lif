import type { DataViewState } from '@/components/data-view/data-view';

/** Does anything narrow the view: a search text, a value, a flag or a scope? Sort, columns and mode do not. */
export const isFiltered = (state: DataViewState): boolean =>
  state.search.trim() !== '' || Object.keys(state.facets).length > 0 || state.blocked || state.blocking || state.scope !== null;

/** The name of the one reset, on every surface that offers it (the toolbar, FoundNothing): it says what it clears. */
export const CLEAR_ALL = 'Clear all, scope included';

/** The state without any filter, scope included (the one reset); sort, hidden columns and mode stay. */
export const clearFilters = (state: DataViewState): DataViewState => ({
  ...state,
  search: '',
  facets: {},
  blocked: false,
  blocking: false,
  scope: null
});

/** The tags of the rows, each once, in alphabetical order: the choices of the tag facet. */
export function tagOptions(rows: Iterable<{ tags: readonly string[] }>): string[] {
  const tags = new Set<string>();
  for (const row of rows) for (const tag of row.tags) tags.add(tag);
  return [...tags].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
