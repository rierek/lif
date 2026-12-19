import { Ban, Construction } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { clearFilters, isFiltered } from '@/components/find/facet-state';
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
  /** The end of the bar: the Columns menu of the table. */
  after: ReactNode;
  /** An icon bar for the top of a page: search opens into a field, the filter chips and one Clear all go below it. Pass `after` as icon `Button`s. */
  compact?: boolean;
}

const labelsFor = (filtered: boolean): Partial<DataViewToolbarLabels> => ({
  search: 'Search items',
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? 'item' : 'items'}`)
});

// The switches only lif has; the group frames them. In the icon bar they are icons too, named and titled by their label:
// Ban (a no-entry sign) for an item that cannot go on, Construction (a roadblock) for one that holds others up.
const SWITCHES = [
  { value: 'blocked', label: 'Blocked', 'data-testid': 'filter-blocked' },
  { value: 'blocking', label: 'Blocking', 'data-testid': 'filter-blocking' }
] as const;
const ICON_SWITCHES = [
  { ...SWITCHES[0], icon: Ban },
  { ...SWITCHES[1], icon: Construction }
];

/**
 * The search, filters and sort of the items page: the FEK data-view toolbar, plus the switches only lif has (Blocked, Blocking) and the
 * scope chip. It edits the data-view state; the server filter follows from it (`toItemFilter`).
 * The box keeps its own text: the URL answers a keystroke a render later, and a value that comes back late would move the cursor to
 * the end. A `state.search` that is not one this box sent (Back, "Clear all") replaces the text.
 */
export function ItemToolbar({ state, onChange, columns, rows, total, scopeLabel, error, after, compact }: ItemToolbarProps) {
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
        after={after}
        compact={compact}
        extraChips={scopeChip}
        clear={compact ? clearFilters : undefined}
        active={compact ? filtered : undefined}
        extra={
          <>
            <ToggleGroup
              label="Blocked or blocking"
              multiple
              options={compact ? ICON_SWITCHES : SWITCHES}
              value={SWITCHES.filter((s) => state[s.value]).map((s) => s.value)}
              onValueChange={(on) => change({ ...shown, blocked: on.includes('blocked'), blocking: on.includes('blocking') })}
            />
            {!compact && scopeChip}
          </>
        }
      />
      {error !== undefined && <Alert data-testid="search-error">{error}</Alert>}
    </Stack>
  );
}
