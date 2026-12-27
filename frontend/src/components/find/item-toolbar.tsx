import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { clearFilters, isFiltered } from '@/components/find/facet-state';
import type { DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar, type DataViewToolbarLabels, type ScopeOption } from '@/components/data-view-toolbar/data-view-toolbar';
import { ReadyToggle } from '@/components/find/ready-toggle';
import { SearchPlacesMenu } from '@/components/find/search-places-menu';
import { Chip } from '@/components/ui/chip';
import { Stack } from '@/components/ui/stack';
import { focusFirstRow, isSearchEnter, isSearchField } from '@/lib/focus-search';
import { lazyPart } from '@/lib/lazy-part';
import type { Row } from '@/lib/live-store';
import { FLAT_ORDER } from '@/lib/order';
import { searchHint } from '@/lib/search-places';
import { useSlow } from '@/lib/use-slow';

export interface ItemToolbarProps {
  /** The data view state the toolbar edits: search, facets, sort, Ready and scope. */
  state: DataViewState;
  /** `replace`: the change takes the place of the history entry (the rest of the typing of a search). */
  onChange: (state: DataViewState, replace: boolean) => void;
  /** The filter columns (`findColumns`): the facets the toolbar offers. */
  columns: readonly Column<Row>[];
  /** What the server found (search included): the toolbar counts the values of these rows and does not search them again. */
  rows: readonly Row[];
  /** Every item of the store. */
  total: number;
  /** The title of the scope item; the ID until the store knows it. */
  scopeLabel: string | undefined;
  /** The server has not answered the search yet: after 300 ms the count says that it searches, not the old or unfiltered numbers. */
  pending?: boolean;
  /** The server refused the search or filter. The toolbar says so in its own words, never the server's. */
  error: string | undefined;
  /** With `error`: the list still shows an earlier result of the server; without it nothing narrowed the list. */
  kept?: boolean;
  /** The rows the view can be scoped to: the Filter menu offers them in its Scope field. */
  scopes?: readonly ScopeOption[];
  /** How the shown view is ordered while no sort key is set, as a phrase: the Sort button names it and the Sort menu says it (beans-td3t). */
  defaultOrder: string;
  /** A search orders the list by relevance where no sort key does: without one the button is named "Sort: relevance" and the menu says the best match comes first. */
  relevance?: boolean;
  /** The quick filter Ready; off for a list where nothing can be ready (the archive). Default true. */
  ready?: boolean;
  /** What tunes the view: the view button (`ViewMenu`) and on the Board "Group: …" (`GroupMenu`); it comes after Ready. */
  views?: ReactNode;
  /** The "Keys and legend" button; it ends the bar. */
  help?: ReactNode;
  /** The scope is the root of the view, not a filter (Waves): no scope chip, no Scope field, no Sort, and "Clear all" keeps it. */
  rooted?: boolean;
  /** The view has a sort to choose (default); the Board has a fixed order. A sort in the address stays. */
  sortable?: boolean;
  /** What the count counts, in the singular (`item`, the Board: `card`). */
  unit?: string;
  /** What takes the place of the bar while it holds a `[data-slot=row-cover]` element (the bulk bar); the chips below stay and nothing moves. */
  cover?: ReactNode;
}

/**
 * The line under the sort keys, when it is not the default order. With keys it says what breaks their ties (`orderRows`): the ID;
 * after the Blocked mark, which only splits the rows, the order they came in, in the List and in the Roadmap alike. The manual
 * order wins over a search.
 */
const sortNote = (sort: DataViewState['sort'], relevance: boolean) => {
  if (sort[0]?.id === 'order') return undefined;
  if (sort.length > 0) return () => `Then by: ${sort.some((key) => key.id === 'blocked') ? (relevance ? 'best match' : FLAT_ORDER) : 'ID'}`;
  return relevance ? () => 'Best match first.' : undefined;
};

const labelsFor = (filtered: boolean, relevance: boolean, unit: string, note: ((order: string) => string) | undefined): Partial<DataViewToolbarLabels> => ({
  search: 'Search this list',
  // The icon button's tooltip and name: "Sort: default order", with keys "Sort: Priority, Title, 2 keys" (the count badge is visible text of the button).
  sortDefault: relevance ? 'relevance' : 'default order',
  ...(note && { sortNote: note }),
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? unit : `${unit}s`}`)
});

/** What the server's refusal of a filter holds when it names an item that does not exist (`ErrUnknownRoot`, after the name of the field). */
const UNKNOWN_ITEM = 'unknown item';

const keepRoot = (state: DataViewState): DataViewState => ({ ...clearFilters(state), scope: state.scope });

const Alert = lazyPart(() => import('@/components/ui/alert').then((m) => m.Alert));

/**
 * The one toolbar of every list page: the FEK data-view toolbar as an icon bar, plus the quick filter Ready and the scope chip. The controls
 * come in a fixed order, Search, Filter, Sort, Ready, `views`, `help`, in groups cut by thin dividers; a page leaves out a slot
 * it does not need. Blocked, Blocking and the scope are fields of the Filter menu. Below the bar the filter chips and the scope chip share one style, and one Clear all resets all of
 * them, the scope included. It edits the data-view state; the server filter follows from it (`toItemFilter`).
 * The box keeps its own text: the URL answers a keystroke a render later, and a value that comes back late would move the cursor to
 * the end. A `state.search` that is not one this box sent (Back, "Clear all") replaces the text.
 */
export function ItemToolbar({ state, onChange, columns, rows, total, scopeLabel, scopes, defaultOrder, relevance = false, pending = false, error, kept = false, ready = true, views, help, cover, rooted = false, sortable = true, unit = 'item' }: ItemToolbarProps) {
  const [text, setText] = useState(state.search);
  const sent = useRef<string[]>([]);
  useEffect(() => {
    const at = sent.current.lastIndexOf(state.search);
    if (at >= 0) sent.current.splice(0, at + 1);
    else {
      sent.current = [];
      setText(state.search);
    }
  }, [state.search]);
  // The text `Enter` was pressed on, until the list shows what it finds.
  const [entered, setEntered] = useState<string>();
  useEffect(() => {
    if (entered === undefined) return;
    if (text !== entered) return setEntered(undefined);
    if (pending || state.search.trim() !== text.trim()) return;
    // A frame later the list has drawn the answer; a `pending` that comes before it takes this one back.
    const frame = requestAnimationFrame(() => {
      setEntered(undefined);
      if (isSearchField(document.activeElement)) focusFirstRow();
    });
    return () => cancelAnimationFrame(frame);
  }, [entered, pending, text, state.search]);
  // The toolbar offers a filter only for a column that is shown; the page has no table column for most of them, so it never hides one.
  const shown = useMemo(() => ({ ...state, search: text, hidden: [] }), [state, text]);
  const filtered = isFiltered(rooted ? { ...state, scope: null } : state);
  const searching = useSlow(pending);
  const labels = useMemo(
    () => ({
      ...labelsFor(filtered, relevance, unit, sortNote(state.sort, relevance)),
      searchPlaceholder: searchHint(state.searchIn),
      ...(searching && { result: () => 'Searching…' })
    }),
    [filtered, relevance, unit, state.sort, state.searchIn, searching]
  );
  const change = (next: DataViewState) => {
    const typed = next.search !== text;
    if (typed) {
      setText(next.search);
      sent.current.push(next.search);
    }
    onChange({ ...next, hidden: state.hidden }, typed && state.search !== '');
  };

  const scopeChip =
    !rooted && state.scope !== null ? (
      <Chip data-testid="scope" label="In" value={scopeLabel ?? state.scope} removeLabel="Clear scope" onRemove={() => change({ ...shown, scope: null })} />
    ) : null;

  return (
    <Stack
      gap={1}
      onKeyDown={(event) => {
        if (!isSearchEnter(event)) return;
        event.preventDefault();
        setEntered(text);
      }}
    >
      <DataViewToolbar
        state={shown}
        onChange={change}
        columns={columns}
        rows={rows}
        shown={rows.length}
        searched
        total={total}
        labels={labels}
        searchEnd={<SearchPlacesMenu places={state.searchIn} onChange={(searchIn) => change({ ...shown, searchIn })} />}
        defaultOrder={defaultOrder}
        extraChips={scopeChip}
        clear={rooted ? keepRoot : clearFilters}
        sortable={sortable && !rooted}
        active={filtered}
        scopes={rooted ? undefined : scopes}
        cover={cover}
        groups={[
          ready && <ReadyToggle on={state.ready} onChange={(on) => change({ ...shown, ready: on })} />,
          views,
          help
        ]}
      />
      {error !== undefined && (
        <Suspense fallback={null}>
          <Alert data-testid="search-error">
            {error.includes(UNKNOWN_ITEM)
              ? 'The item of this filter is not here any more. Clear the filter.'
              : `The ${state.search.trim() === '' ? 'filter' : 'search'} did not run, so the list ${kept ? 'still shows the last result' : 'is not filtered by it'}. Reload the page to try again.`}
          </Alert>
        </Suspense>
      )}
    </Stack>
  );
}
