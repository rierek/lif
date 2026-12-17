import type { DataViewState } from '@/components/data-view/data-view';

export type FacetKind = 'include' | 'exclude';

const without = (values: readonly string[], value: string) => values.filter((v) => v !== value);

/**
 * Picks or drops `value` of a field. A value is in at most one of the two lists: choosing it as "only" removes it from "not"
 * and the other way round. A field left with no value leaves the state.
 */
export function toggleFacet(state: DataViewState, field: string, kind: FacetKind, value: string): DataViewState {
  const choice = state.facets[field] ?? { include: [], exclude: [] };
  const other: FacetKind = kind === 'include' ? 'exclude' : 'include';
  const next = {
    [kind]: choice[kind].includes(value) ? without(choice[kind], value) : [...choice[kind], value],
    [other]: without(choice[other], value)
  } as Record<FacetKind, string[]>;
  const facets = { ...state.facets };
  if (next.include.length === 0 && next.exclude.length === 0) delete facets[field];
  else facets[field] = next;
  return { ...state, facets };
}

/** Does anything narrow the view: a search text, a value, a flag or a scope? Sort, columns and mode do not. */
export const isFiltered = (state: DataViewState): boolean =>
  state.search.trim() !== '' || Object.keys(state.facets).length > 0 || state.blocked || state.blocking || state.scope !== null;

/** The state without any filter; sort, hidden columns and mode stay. */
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

/** The fields of a row a facet reads. */
export interface Countable {
  status: string;
  type: string;
  priority?: string | null;
  tags: readonly string[];
}

/**
 * How many of `rows` have each value of the facet `field` (a row counts once per tag). A row without a value counts
 * under `none` when that is given, else not at all. For priority, `none` is the default priority: the server's Only and Not
 * filter read an item without one as that same default.
 */
export function countValues(rows: readonly Countable[], field: string, none = ''): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const own = (row as unknown as Record<string, unknown>)[field];
    const values = Array.isArray(own) ? (own as string[]) : [own];
    for (const value of values) {
      const name = typeof value === 'string' && value !== '' ? value : none;
      if (name !== '') counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return counts;
}
