import { FACET_FIELDS } from '@/components/find/item-filter';
import { decode, encode, type DataViewState, type UrlBase } from '@/components/data-view/data-view';

/** What the items view starts with: the default order (no sort), the tag column hidden. A state equal to it leaves the URL clean. */
export const VIEW_BASE: UrlBase = { sort: [], hidden: ['tags'] };

/** The router keeps the data-view query string whole under one key, so repeated parameters (`f.status=a&f.status=b`) survive. */
export type ViewSearch = { view?: string };

export const parseSearch = (search: string): Record<string, unknown> => ({ view: search.replace(/^\?/, '') });

export const stringifySearch = (search: Record<string, unknown>): string => (typeof search.view === 'string' && search.view !== '' ? `?${search.view}` : '');

export const viewToSearch = (state: DataViewState): ViewSearch => ({ view: encode(state, VIEW_BASE).toString() || undefined });

/**
 * A typed or stale URL can hold what the page never writes: a field the server cannot filter on, or a value that is both
 * "only" and "not". Both are dropped here, so the facets, the count and the server filter say the same thing.
 */
function cleanFacets(facets: DataViewState['facets']): DataViewState['facets'] {
  const clean: DataViewState['facets'] = {};
  for (const field of Object.keys(FACET_FIELDS)) {
    const choice = facets[field];
    if (!choice) continue;
    const include = choice.include.filter((v) => !choice.exclude.includes(v));
    const exclude = choice.exclude.filter((v) => !choice.include.includes(v));
    if (include.length > 0 || exclude.length > 0) clean[field] = { include, exclude };
  }
  return clean;
}

/**
 * `relevance` was a sort key of the old control and may stand in a saved URL. It is no key any more: a search with no key
 * is in relevance order, so the key is dropped rather than shown as a field it does not name.
 */
export const searchToView = (search: ViewSearch): DataViewState => {
  const state = decode(search.view ?? '', VIEW_BASE);
  return { ...state, facets: cleanFacets(state.facets), sort: state.sort.filter((key) => key.id !== 'relevance') };
};
