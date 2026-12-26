import { knownSort } from './order';
import { FACET_FIELDS, YES } from '@/components/find/item-filter';
import { decode, encode, type DataViewState, type UrlBase } from '@/components/data-view/data-view';

/**
 * What the items view starts with: the default order (no sort), the tag column hidden, and on a narrow window also Type, Blocked, Priority and ID,
 * so the title fits. A state equal to it leaves the URL clean; a column choice is written against it (`viewToSearch`).
 */
export const viewBase = (narrow: boolean): UrlBase => ({ sort: [], hidden: narrow ? ['type', 'blocked', 'priority', 'id', 'tags'] : ['tags'] });

/**
 * The router keeps the data-view query string whole under `view`, so repeated parameters (`f.status=a&f.status=b`) survive.
 * `item` is the stack of open item drawers, the first step first (`item=a&item=b`); it is not a view parameter and travels beside it.
 * An old link with one `item` is a stack of one. The string also carries the page settings (`readPage`).
 * `new=1` shows the form of a new item in the drawer, `parent=<id>` preselects its parent; both travel beside the view like `item`.
 */
export type ViewSearch = { view?: string; item?: readonly string[]; new?: true; parent?: string };

/** The views of the items page, in the order of the switch; the first is the default and writes no parameter. A new view joins here. */
export const ITEMS_VIEWS = ['list', 'roadmap', 'board', 'waves'] as const;
export type ItemsView = (typeof ITEMS_VIEWS)[number];

/** What the page itself holds, beside the data view. They are no data-view parameters and survive every change of it. */
export interface PageSettings {
  /** The view: the table (List), the tree by line (Roadmap), one column per status (Board) or the children of the scope as a graph (Waves). */
  view: ItemsView;
  /** Board: "Group by", as written; `null`: no lanes. */
  group: string | null;
  /** Board: the lanes a person picked, sorted; empty: all lanes. */
  lanes: readonly string[];
  /** Board: the statuses whose columns a person hid, sorted; empty: all columns. Not the hidden columns of the table (`hide`). */
  hiddenColumns: readonly string[];
  /** Board: the order of the columns, whole, as a person moved them; empty: the default order (`lib/column-order.ts`). */
  statusOrder: readonly string[];
  /** List and Archive: the order of the table columns, whole, as a person moved them; empty: the default order. */
  columnOrder: readonly string[];
  /** Board: items of a type with emphasis are cards too. */
  containers: boolean;
  /** Roadmap: done work is hidden. */
  hideDone: boolean;
  /** Roadmap: runs of done siblings fold into one row. */
  fold: boolean;
  /** Roadmap: the progress columns (bar, percentage, done of all) show. */
  progress: boolean;
  /** Waves: the critical path is marked. */
  path: boolean;
  /** Waves: the redundant links are drawn. */
  redundant: boolean;
  /** The ID of the open saved view (`saved=<id>`); it says which view the list is compared with. */
  saved: string | null;
}

const PAGE_KEYS = ['view', 'group', 'lane', 'hidecol', 'statusorder', 'colorder', 'containers', 'hidedone', 'fold', 'progress', 'path', 'redundant', 'saved'];
/** A list of the page settings: sorted and without doubles, so the same choice reads and writes the same way. */
const listOf = (values: readonly string[]) => orderOf(values).sort();
/** A list whose order says something: as written, without doubles. */
const orderOf = (values: readonly string[]) => [...new Set(values)].filter((value) => value !== '');

/**
 * The page settings ride in the view string beside the data-view parameters: `view=roadmap`, `group=<value>`, `lane=<key>` and
 * `hidecol=<status>` (both repeated), `statusorder=<status>` and
 * `colorder=<column>` (repeated, in order),
 * `containers=1`, `hidedone=1`, `fold=0`, `progress=0`, `path=0`, `redundant=1`, `saved=<id>`.
 * (The router's `view` search key holds that whole string; this `view` is one parameter inside it.)
 */
export const readPage = (search: ViewSearch): PageSettings => {
  const params = new URLSearchParams(search.view ?? '');
  const view = ITEMS_VIEWS.find((name) => name === params.get('view')) ?? ITEMS_VIEWS[0];
  return {
    view,
    group: params.get('group'),
    lanes: listOf(params.getAll('lane')),
    hiddenColumns: listOf(params.getAll('hidecol')),
    statusOrder: orderOf(params.getAll('statusorder')),
    columnOrder: orderOf(params.getAll('colorder')),
    containers: params.get('containers') === '1',
    hideDone: params.get('hidedone') === '1',
    fold: params.get('fold') !== '0',
    progress: params.get('progress') !== '0',
    path: params.get('path') !== '0',
    redundant: params.get('redundant') === '1',
    saved: params.get('saved')
  };
};

/** `search` with the page settings written into its view string; a default leaves no parameter. */
export const withPage = (search: ViewSearch, settings: PageSettings): ViewSearch => {
  const params = new URLSearchParams(search.view ?? '');
  for (const key of PAGE_KEYS) params.delete(key);
  if (settings.view !== ITEMS_VIEWS[0]) params.set('view', settings.view);
  if (settings.group) params.set('group', settings.group);
  for (const lane of listOf(settings.lanes)) params.append('lane', lane);
  for (const status of listOf(settings.hiddenColumns)) params.append('hidecol', status);
  for (const status of orderOf(settings.statusOrder)) params.append('statusorder', status);
  for (const column of orderOf(settings.columnOrder)) params.append('colorder', column);
  if (settings.containers) params.set('containers', '1');
  if (settings.hideDone) params.set('hidedone', '1');
  if (!settings.fold) params.set('fold', '0');
  if (!settings.progress) params.set('progress', '0');
  if (!settings.path) params.set('path', '0');
  if (settings.redundant) params.set('redundant', '1');
  if (settings.saved) params.set('saved', settings.saved);
  return { ...search, view: params.toString() || undefined };
};

/**
 * `/roadmap` was the page of the Roadmap before it became a view of the items page. An old link keeps its search keys and its open
 * item; `layout=list` (the flat list the Roadmap had) becomes the List view, any other link the Roadmap view.
 */
export const roadmapRedirect = (search: ViewSearch): ViewSearch => {
  const params = new URLSearchParams(search.view ?? '');
  const view = params.get('layout') === 'list' ? ITEMS_VIEWS[0] : 'roadmap';
  params.delete('layout');
  const kept = { ...search, view: params.toString() || undefined };
  return withPage(kept, { ...readPage(kept), view });
};

/** A malformed escape (`%E0%A4%A`) is no item: the page opens without a drawer instead of failing. */
const decodeItem = (value: string): string | undefined => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
};

/** Splits `item`, `new` and `parent` off the query string; the rest stays byte for byte (a view string is compared and re-encoded elsewhere). */
export const parseSearch = (search: string): Record<string, unknown> => {
  const item: string[] = [];
  const rest: string[] = [];
  const form: { new?: true; parent?: string } = {};
  for (const part of search.replace(/^\?/, '').split('&')) {
    if (part === '') continue;
    if (part.startsWith('item=')) {
      const id = decodeItem(part.slice(5));
      if (id) item.push(id);
    } else if (part === 'new=1') form.new = true;
    else if (part.startsWith('parent=')) form.parent = decodeItem(part.slice(7)) || undefined;
    else rest.push(part);
  }
  return { view: rest.join('&'), ...(item.length > 0 ? { item } : {}), ...form };
};

export const stringifySearch = (search: Record<string, unknown>): string => {
  const item = Array.isArray(search.item) ? search.item.map((id) => `item=${encodeURIComponent(String(id))}`) : [];
  const parent = typeof search.parent === 'string' ? `&parent=${encodeURIComponent(search.parent)}` : '';
  const form = search.new ? `new=1${parent}` : '';
  const text = [typeof search.view === 'string' ? search.view : '', ...item, form].filter((part) => part !== '').join('&');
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
  for (const field of FACET_FIELDS) {
    const choice = facets[field];
    if (!choice) continue;
    const include = choice.include.filter((v) => !choice.exclude.includes(v));
    const exclude = choice.exclude.filter((v) => !choice.include.includes(v));
    if (include.length > 0 || exclude.length > 0) clean[field] = { include, exclude };
  }
  return clean;
}

/**
 * A saved or hand-made URL may name a sort key that orders nothing (`relevance` of the old control, a typo, the manual order beside
 * another key). It is dropped rather than shown, or counted, as a key.
 */
export const searchToView = (search: ViewSearch, narrow = false): DataViewState => {
  const base = viewBase(narrow);
  const params = new URLSearchParams(search.view ?? '');
  const hidden = readHidden(params, base);
  params.delete('hide');
  params.delete('show');
  const state = { ...decode(params.toString(), base), hidden };
  return { ...state, facets: cleanFacets(withLegacyFlags(state.facets, params)), sort: knownSort(state.sort) };
};

/** `blocked=1` and `blocking=1` were two switches of the bar. An old link still reads: each is now the field of that name set to Yes. */
function withLegacyFlags(facets: DataViewState['facets'], params: URLSearchParams): DataViewState['facets'] {
  const next = { ...facets };
  for (const field of ['blocked', 'blocking']) {
    if (params.get(field) !== '1') continue;
    const choice = next[field] ?? { include: [], exclude: [] };
    next[field] = { ...choice, include: [...new Set([...choice.include, YES])] };
  }
  return next;
}
