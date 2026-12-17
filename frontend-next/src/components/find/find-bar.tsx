import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { isFiltered } from '@/components/find/facet-state';
import type { DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar, DataViewToolbarToggle, type DataViewToolbarLabels } from '@/components/data-view-toolbar/data-view-toolbar';
import type { Row } from '@/lib/live-store';
import { cn } from '@/lib/utils';
import { FOCUS } from './styles';

export interface FindBarProps {
  state: DataViewState;
  /** `replace`: the change takes the place of the history entry (the rest of the typing of a search). */
  onChange: (state: DataViewState, replace: boolean) => void;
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
}

// While a search is on, the server's relevance is the order until a sort key is set (`orderRows`).
const DEFAULT_ORDER = 'status, then priority, type and title';
const labelsFor = (filtered: boolean, searching: boolean): Partial<DataViewToolbarLabels> => ({
  search: 'Search items',
  sortDefault: searching ? 'Relevance' : 'Default',
  sortNote: (order) => (searching ? 'Without a sort key the best match comes first.' : `Default order: ${order}`),
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? 'item' : 'items'}`)
});

/**
 * The search, filters and sort of the items page: the FEK data-view toolbar, plus the switches only lif has (Blocked, Blocking) and the
 * scope chip. It edits the data-view state; the server filter follows from it (`toItemFilter`).
 * The box keeps its own text: the URL answers a keystroke a render later, and a value that comes back late would move the cursor to
 * the end. A `state.search` that is not one this box sent (Back, "Clear all") replaces the text.
 */
export function FindBar({ state, onChange, columns, rows, total, scopeLabel, error, after }: FindBarProps) {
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
  const searching = state.search.trim() !== '';
  const labels = useMemo(() => labelsFor(filtered, searching), [filtered, searching]);
  const change = (next: DataViewState) => {
    const typed = next.search !== text;
    if (typed) {
      setText(next.search);
      sent.current.push(next.search);
    }
    onChange({ ...next, hidden: state.hidden }, typed && state.search !== '');
  };

  return (
    <div className="mb-3 grid gap-1">
      <DataViewToolbar
        state={shown}
        onChange={change}
        columns={columns}
        rows={rows}
        shown={rows.length}
        searched
        defaultOrder={DEFAULT_ORDER}
        total={total}
        labels={labels}
        after={after}
        menu={
          <>
            <DataViewToolbarToggle pressed={state.blocked} onClick={() => change({ ...shown, blocked: !state.blocked })} data-testid="filter-blocked">
              Blocked
            </DataViewToolbarToggle>
            <DataViewToolbarToggle pressed={state.blocking} onClick={() => change({ ...shown, blocking: !state.blocking })} data-testid="filter-blocking">
              Blocking
            </DataViewToolbarToggle>
          </>
        }
        extra={
          <>
            {state.scope !== null && (
              <span data-testid="scope" className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border-strong bg-inset pl-3 text-sm">
                <span>
                  In <span className="font-semibold">{scopeLabel ?? state.scope}</span>
                </span>
                <button
                  type="button"
                  aria-label="Clear scope"
                  onClick={() => change({ ...shown, scope: null })}
                  className={cn('grid size-9 place-items-center rounded-md hover:bg-canvas', FOCUS)}
                >
                  ×
                </button>
              </span>
            )}
          </>
        }
      />
      {error !== undefined && (
        <p role="alert" data-testid="search-error" className="text-sm text-status-danger">
          {error}
        </p>
      )}
    </div>
  );
}
