// What a saved view means for the items page: the address that opens it, whether the list differs from it, what it filters and which of
// its values the project no longer has. Pure; the data is in components/saved-views/store.ts.
import type { DataViewState } from '@/components/data-view/data-view';
import type { SavedViewsAllFragment } from '@/graphql/views/generated';
import { readPage, searchToView, withPage, type ViewSearch } from '@/lib/view-url';
import type { Workflow } from '@/lib/workflow';

export type SavedView = SavedViewsAllFragment['views'][number];

/** The values a filter can name that the project configures; a tag exists only while an item carries it, so a view keeps its tags. */
export const CONFIGURED = ['status', 'type', 'priority'] as const;

/** `views` with `view` at the place `to`, moved there or put in; a place past the end is the end. */
export function placed(views: readonly SavedView[], view: SavedView, to: number): SavedView[] {
  const next = views.filter((v) => v.id !== view.id);
  next.splice(to, 0, view);
  return next;
}

/** The view string that opens a view: its saved query and its ID, no open item. */
export function openSearch({ id, query }: SavedView): string {
  const search = { view: query };
  return withPage(search, { ...readPage(search), saved: id }).view!;
}

/** What the address shows as a query to save or compare: the view string without the ID of the open view. */
export function queryOf(search: ViewSearch): string {
  return withPage(search, { ...readPage(search), saved: null }).view ?? '';
}

/** A query with the order of its lists and of its parameters taken out of it, as a window of one width reads it. */
function canonical(query: string, narrow: boolean): string {
  const search = { view: query };
  const state = searchToView(search, narrow);
  const sorted = (values: readonly string[]) => [...values].sort();
  return JSON.stringify([
    {
      ...state,
      search: state.search.trim(),
      hidden: sorted(state.hidden),
      facets: Object.keys(state.facets)
        .sort()
        .map((field) => [field, sorted(state.facets[field]!.include), sorted(state.facets[field]!.exclude)])
    },
    { ...readPage(search), saved: null }
  ]);
}

/** Whether two queries show the same list: search, filters, Ready, scope, sort, columns, List or Roadmap and the Roadmap settings. */
export function sameList(a: string, b: string): boolean {
  // Equal in a narrow list and in a wide one: a column switched on or off counts at every width (each width hides others by
  // itself), and "Changed" does not come or go when a drawer narrows the list.
  return a === b || (canonical(a, false) === canonical(b, false) && canonical(a, true) === canonical(b, true));
}

/**
 * What the icon of a view says it filters: one status, the Ready filter, the Roadmap, or nothing of the three. The status is the only
 * one of the configured `statuses` the choice lets through: a pick in the Filter is written as the unchecked values, a link may name
 * the checked one.
 */
export function viewKind(query: string, statuses: readonly { name: string }[]): { status: string } | 'ready' | 'roadmap' | 'list' {
  const state = searchToView({ view: query });
  const choice = state.facets.status;
  if (choice) {
    const shown = statuses.filter(({ name }) => (choice.include.length === 0 || choice.include.includes(name)) && !choice.exclude.includes(name));
    if (shown.length === 1) return { status: shown[0]!.name };
  }
  if (state.ready) return 'ready';
  return readPage({ view: query }).view === 'roadmap' ? 'roadmap' : 'list';
}

export type Known = Pick<Workflow, (typeof CONFIGURED)[number]>;

/** `state` without the statuses, types and priorities the project does not configure; the same object when there is none. */
export function withoutGone(state: DataViewState, workflow: Known): DataViewState {
  const facets = { ...state.facets };
  let dropped = false;
  for (const field of CONFIGURED) {
    const choice = facets[field];
    if (!choice) continue;
    const keep = (value: string) => value === '' || workflow[field](value).known;
    const include = choice.include.filter(keep);
    const exclude = choice.exclude.filter(keep);
    if (include.length === choice.include.length && exclude.length === choice.exclude.length) continue;
    dropped = true;
    if (include.length > 0 || exclude.length > 0) facets[field] = { include, exclude };
    else delete facets[field];
  }
  return dropped ? { ...state, facets } : state;
}
