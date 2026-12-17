import { useEffect, useId, useRef, useState } from 'react';
import type { DataViewState } from '@/components/data-view/data-view';
import { cn } from '@/lib/utils';
import { clearFilters, isFiltered } from './facet-state';
import { BUTTON, FOCUS } from './styles';


export interface SearchBoxProps {
  value: string;
  onChange: (text: string) => void;
  /** The server's message for the text (a query it cannot parse); the last result stays on screen. */
  error?: string;
}

/**
 * The search box of the items view. The text goes out through `useFound`, which debounces it.
 * The box keeps its own text: the URL answers a keystroke a render later, and a value that comes back late would move the
 * cursor to the end. A `value` that is not one this box sent (Back, "Clear filters") replaces the text.
 */
export function SearchBox({ value, onChange, error }: SearchBoxProps) {
  const errorId = useId();
  const [text, setText] = useState(value);
  const sent = useRef<string[]>([]);
  useEffect(() => {
    const at = sent.current.lastIndexOf(value);
    if (at >= 0) sent.current.splice(0, at + 1);
    else {
      sent.current = [];
      setText(value);
    }
  }, [value]);
  return (
    <div className="min-w-48 flex-1">
      <input
        type="search"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          sent.current.push(e.target.value);
          onChange(e.target.value);
        }}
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

/**
 * What the view shows when the server finds no item: the text, a button that clears the search text only, and, while
 * something else narrows the view, a button that clears the rest too.
 */
export function FoundNothing({ state, onChange }: { state: DataViewState; onChange: (state: DataViewState) => void }) {
  const text = state.search.trim();
  const rest = isFiltered({ ...state, search: '' });
  return (
    <div data-testid="found-nothing" className="flex flex-col items-start gap-3 p-6 text-sm text-text">
      <p>{text === '' ? 'No item matches the filters.' : <>No item matches <q className="font-semibold">{text}</q>.</>}</p>
      <div className="flex flex-wrap gap-2">
        {text !== '' && (
          <button type="button" data-testid="clear-search" onClick={() => onChange({ ...state, search: '' })} className={BUTTON}>
            Clear search
          </button>
        )}
        {rest && (
          <button type="button" data-testid="found-nothing-clear-filters" onClick={() => onChange(clearFilters(state))} className={BUTTON}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
