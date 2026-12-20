import { FACET_FIELDS } from '@/components/find/item-filter';
import { decode, encode, type DataViewState, type UrlBase } from '@/components/data-view/data-view';

/**
 * What the items view starts with: the default order (no sort), the tag column hidden, and on a narrow window also Type, Blocked, Priority and ID,
 * so the title fits. A state equal to it leaves the URL clean; a column choice is written against it (`viewToSearch`).
 */
export const viewBase = (narrow: boolean): UrlBase => ({ sort: [], hidden: narrow ? ['type', 'blocked', 'priority', 'id', 'tags'] : ['tags'] });

/**
 * The router keeps the data-view query string whole under `view`, so repeated parameters (`f.status=a&f.status=b`) survive.
 * `item` is the open item of the drawer; it is not a view parameter and travels beside it.
 */
export type ViewSearch = { view?: string; item?: string };

/** The settings of the roadmap. */
export interface RoadmapSettings {
  /** Done work is hidden. */
  hideDone: boolean;
  /** Runs of done siblings fold into one row. */
  fold: boolean;
  /** The items show as the table instead of the tree. */
  list: boolean;
}

const ROADMAP_KEYS = ['hidedone', 'fold', 'layout'];

/** The roadmap settings ride in the view string beside the data-view parameters: `hidedone=1`, `fold=0`, `layout=list`. */
export const readRoadmap = (search: ViewSearch): RoadmapSettings => {
  const params = new URLSearchParams(search.view ?? '');
  return { hideDone: params.get('hidedone') === '1', fold: params.get('fold') !== '0', list: params.get('layout') === 'list' };
};

/** `search` with the roadmap settings written into its view string; a default leaves no parameter. */
export const withRoadmap = (search: ViewSearch, settings: RoadmapSettings): ViewSearch => {
  const params = new URLSearchParams(search.view ?? '');
  for (const key of ROADMAP_KEYS) params.delete(key);
  if (settings.hideDone) params.set('hidedone', '1');
  if (!settings.fold) params.set('fold', '0');
  if (settings.list) params.set('layout', 'list');
  return { ...search, view: params.toString() || undefined };
};

/** A malformed escape (`%E0%A4%A`) is no item: the page opens without a drawer instead of failing. */
const decodeItem = (value: string): string | undefined => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
};

/** Splits the `item` parameter off the query string; the rest stays byte for byte (a view string is compared and re-encoded elsewhere). */
export const parseSearch = (search: string): Record<string, unknown> => {
  let item: string | undefined;
  const rest: string[] = [];
  for (const part of search.replace(/^\?/, '').split('&')) {
    if (part === '') continue;
    if (part.startsWith('item=')) item ??= decodeItem(part.slice(5));
    else rest.push(part);
  }
  return { view: rest.join('&'), ...(item ? { item } : {}) };
};

export const stringifySearch = (search: Record<string, unknown>): string => {
  const parts = [typeof search.view === 'string' ? search.view : '', typeof search.item === 'string' && search.item !== '' ? `item=${encodeURIComponent(search.item)}` : ''];
  const text = parts.filter((part) => part !== '').join('&');
  return text === '' ? '' : `?${text}`;
};

/**
 * The columns are written as the person's choice against the default of the width, not as a full list: `hide=<id>` for a column
 * the default shows and the person hid, `show=<id>` for one the default hides and the person showed. The default changes with the
 * width (narrow hides more), so a choice stays what it was when the width changes. Showing a column and hiding it again writes nothing.
 * `item` is left out, so a caller adds it from the current URL.
 *
 * A choice made at the other width equals the default here and would not be written. `previous` (the search before this change)
 * keeps it: an old `show=<id>` stays while the column is still visible, an old `hide=<id>` while it is still hidden. Both are
 * dropped the moment the person undoes them. A `show` and a `hide` of one column never stand together; `hide` wins when read.
 */
export const viewToSearch = (state: DataViewState, narrow = false, previous?: ViewSearch): ViewSearch => {
  const base = viewBase(narrow);
  const old = new URLSearchParams(previous?.view ?? '');
  const hide = new Set([...state.hidden.filter((id) => !base.hidden.includes(id)), ...old.getAll('hide').filter((id) => id !== '' && state.hidden.includes(id))]);
  const show = new Set([...base.hidden.filter((id) => !state.hidden.includes(id)), ...old.getAll('show').filter((id) => !state.hidden.includes(id))]);
  const params = encode({ ...state, hidden: base.hidden }, base);
  for (const id of [...hide].sort()) params.append('hide', id);
  for (const id of [...show].sort()) params.append('show', id);
  return { view: params.toString() || undefined };
};

/** The hidden columns of a query: the default of the width, less `show`, plus `hide`. An empty `hide=` (an old link) hides nothing. */
function readHidden(params: URLSearchParams, base: UrlBase): string[] {
  const shown = params.getAll('show');
  const hidden = params.getAll('hide').filter((id) => id !== '');
  return [...new Set([...base.hidden.filter((id) => !shown.includes(id)), ...hidden])];
}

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
export const searchToView = (search: ViewSearch, narrow = false): DataViewState => {
  const base = viewBase(narrow);
  const params = new URLSearchParams(search.view ?? '');
  const hidden = readHidden(params, base);
  params.delete('hide');
  params.delete('show');
  const state = { ...decode(params.toString(), base), hidden };
  return { ...state, facets: cleanFacets(state.facets), sort: state.sort.filter((key) => key.id !== 'relevance') };
};
