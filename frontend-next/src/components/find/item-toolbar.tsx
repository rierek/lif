import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { clearFilters, isFiltered } from '@/components/find/facet-state';
import type { DataViewState } from '@/components/data-view/data-view';
import { DataViewToolbar, type DataViewToolbarLabels } from '@/components/data-view-toolbar/data-view-toolbar';
import type { Row } from '@/lib/live-store';
import { cn } from '@/lib/utils';
import { BUTTON, FOCUS } from './styles';

export interface ItemToolbarProps {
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
  /** An icon bar for the top of a page: search opens into a field, the filter chips and one Clear all go below it. Pass `after` as icon `Button`s. */
  compact?: boolean;
}

const labelsFor = (filtered: boolean): Partial<DataViewToolbarLabels> => ({
  search: 'Search items',
  result: (shown, total) => (filtered ? `${shown} of ${total}` : `${total} ${total === 1 ? 'item' : 'items'}`)
});

// Under 28rem the toggles and gaps give up some room so they and the count share the second row of the bar.
function Toggle({ pressed, onClick, children, testId }: { pressed: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} data-testid={testId} className={cn(BUTTON, 'max-[28rem]:px-1.5', pressed && 'bg-inset font-semibold')}>
      {children}
    </button>
  );
}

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
      <span data-testid="scope" className="inline-flex min-h-(--control-height) items-center gap-1 rounded-md border border-border-strong bg-inset pl-3 text-sm">
        <span>
          In <span className="font-semibold">{scopeLabel ?? state.scope}</span>
        </span>
        <button
          type="button"
          aria-label="Clear scope"
          onClick={() => change({ ...shown, scope: null })}
          className={cn('grid size-(--control-height) place-items-center rounded-md hover:bg-canvas', FOCUS)}
        >
          ×
        </button>
      </span>
    ) : null;

  return (
    <div className="mb-3 grid gap-1">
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
            <Toggle pressed={state.blocked} onClick={() => change({ ...shown, blocked: !state.blocked })} testId="filter-blocked">
              Blocked
            </Toggle>
            <Toggle pressed={state.blocking} onClick={() => change({ ...shown, blocking: !state.blocking })} testId="filter-blocking">
              Blocking
            </Toggle>
            {!compact && scopeChip}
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
