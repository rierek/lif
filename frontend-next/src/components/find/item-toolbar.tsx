import { Ban, Construction } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { CLEAR_ALL, clearFilters, isFiltered } from '@/components/find/facet-state';
import type { DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar, type DataViewToolbarLabels } from '@/components/data-view-toolbar/data-view-toolbar';
import { Alert } from '@/components/ui/alert';
import { Chip } from '@/components/ui/chip';
import { Stack } from '@/components/ui/stack';
import { ToggleGroup } from '@/components/ui/toggle-group';
import type { Row } from '@/lib/live-store';

export interface ItemToolbarProps {
  /** The data view state the toolbar edits: search, facets, sort, switches and scope. */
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
  /** The server's message for the search text (a query it cannot parse); the last result stays on screen. */
  error: string | undefined;
  /** The view switch (`ViewSwitcher`), for a page with more than one view; it comes after the Blocked and Blocking pair. */
  views?: ReactNode;
  /** The "View settings" cog (`ViewSettingsMenu`); it comes after the view switch. */
  settings?: ReactNode;
  /** The Help button; it ends the bar. */
  help?: ReactNode;
}

const labelsFor = (filtered: boolean): Partial<DataViewToolbarLabels> => ({
  search: 'Search items',
  clearAll: CLEAR_ALL,
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? 'item' : 'items'}`)
});

// The switches only lif has, as icons named and titled by their label: Ban (a no-entry sign) for an item that cannot go on,
// Construction (a roadblock) for one that holds others up.
const SWITCHES = [
  { value: 'blocked', label: 'Blocked', 'data-testid': 'filter-blocked', icon: Ban },
  { value: 'blocking', label: 'Blocking', 'data-testid': 'filter-blocking', icon: Construction }
] as const;

/**
 * The one toolbar of every list page: the FEK data-view toolbar as an icon bar, plus the switches only lif has (Blocked, Blocking) and the
 * scope chip. The controls come in a fixed order, Search, Filter, Sort, the Blocked and Blocking pair, `views`, `settings`, `help`; a page
 * leaves out a slot it does not need. Below the bar the filter chips and the scope chip share one style, and one Clear all resets all of
 * them, the scope included. It edits the data-view state; the server filter follows from it (`toItemFilter`).
 * The box keeps its own text: the URL answers a keystroke a render later, and a value that comes back late would move the cursor to
 * the end. A `state.search` that is not one this box sent (Back, "Clear all") replaces the text.
 */
export function ItemToolbar({ state, onChange, columns, rows, total, scopeLabel, error, views, settings, help }: ItemToolbarProps) {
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
  // The toolbar offers a filter only for a column that is shown; the page has no table column for most of them, so it never hides one.
  const shown = useMemo(() => ({ ...state, search: text, hidden: [] }), [state, text]);
  const filtered = isFiltered(state);
  const labels = useMemo(() => labelsFor(filtered), [filtered]);
  const change = (next: DataViewState) => {
    const typed = next.search !== text;
    if (typed) {
      setText(next.search);
      sent.current.push(next.search);
    }
    onChange({ ...next, hidden: state.hidden }, typed && state.search !== '');
  };

  const scopeChip =
    state.scope !== null ? (
      <Chip data-testid="scope" label="In" value={scopeLabel ?? state.scope} removeLabel="Clear scope" onRemove={() => change({ ...shown, scope: null })} />
    ) : null;

  return (
    <Stack gap={1}>
      <DataViewToolbar
        state={shown}
        onChange={change}
        columns={columns}
        rows={rows}
        shown={rows.length}
        searched
        total={total}
        labels={labels}
        compact
        extraChips={scopeChip}
        clear={clearFilters}
        active={filtered}
        extra={
          <ToggleGroup
            label="Blocked or blocking"
            multiple
            options={SWITCHES}
            value={SWITCHES.filter((s) => state[s.value]).map((s) => s.value)}
            onValueChange={(on) => change({ ...shown, blocked: on.includes('blocked'), blocking: on.includes('blocking') })}
          />
        }
        after={
          <>
            {views}
            {settings}
            {help}
          </>
        }
      />
      {error !== undefined && <Alert data-testid="search-error">{error}</Alert>}
    </Stack>
  );
}
