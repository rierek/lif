import { useId } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { cn } from '@/lib/utils';
import { clearFilters, isFiltered } from './facet-state';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const BUTTON = cn('rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset', FOCUS);

export interface SearchBoxProps {
  value: string;
  onChange: (text: string) => void;
  /** The server's message for the text (a query it cannot parse); the last result stays on screen. */
  error?: string;
}

/** The search box of the items view. The text goes out through `useFound`, which debounces it. */
export function SearchBox({ value, onChange, error }: SearchBoxProps) {
  const errorId = useId();
  return (
    <div className="min-w-48 flex-1">
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search items"
        aria-label="Search items"
        aria-invalid={error !== undefined || undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        data-testid="search"
        className={cn(
          'min-h-8 w-full rounded-md border bg-canvas px-3 py-1 text-sm text-text placeholder:text-text-muted',
          error === undefined ? 'border-border-strong' : 'border-status-danger',
          FOCUS
        )}
      />
      {error !== undefined && (
        <p id={errorId} role="alert" data-testid="search-error" className="mt-1 text-sm text-status-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** What the view shows when the server finds no item: the text, and a button that clears the filters. */
export function FoundNothing({ state, onChange }: { state: DataViewState; onChange: (state: DataViewState) => void }) {
  const text = state.search.trim();
  return (
    <div data-testid="found-nothing" className="flex flex-col items-start gap-3 p-6 text-sm text-text">
      <p>{text === '' ? 'No item matches the filters.' : <>No item matches <q className="font-semibold">{text}</q>.</>}</p>
      {isFiltered(state) && (
        <button type="button" data-testid="clear-search" onClick={() => onChange(clearFilters(state))} className={BUTTON}>
          {text === '' ? 'Clear filters' : 'Clear search'}
        </button>
      )}
    </div>
  );
}
