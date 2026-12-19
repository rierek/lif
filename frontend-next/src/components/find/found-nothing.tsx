import type { DataViewState } from '@/components/data-view/data-view';
import { CLEAR_ALL, clearFilters, isFiltered } from '@/components/find/facet-state';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

/**
 * What the table shows when a search or filter finds no item: what was asked, a button to drop the search, and, when
 * something else narrows the view, a button that clears the rest too.
 */
interface FoundNothingProps {
  /** The view that found nothing: its search text and what else narrows it. */
  state: DataViewState;
  /** Applies the view without the search, or without every narrowing (the two buttons). */
  onChange: (state: DataViewState) => void;
}

export function FoundNothing({ state, onChange }: FoundNothingProps) {
  const text = state.search.trim();
  const rest = isFiltered({ ...state, search: '' });
  return (
    <EmptyState
      data-testid="found-nothing"
      message={text === '' ? 'No item matches the filters.' : <>No item matches <q className="font-semibold">{text}</q>.</>}
      actions={
        (text !== '' || rest) && (
          <>
            {text !== '' && (
              <Button appearance="outline" data-testid="clear-search" onClick={() => onChange({ ...state, search: '' })}>
                Clear search
              </Button>
            )}
            {rest && (
              <Button appearance="outline" data-testid="found-nothing-clear-filters" onClick={() => onChange(clearFilters(state))}>
                {CLEAR_ALL}
              </Button>
            )}
          </>
        )
      }
    />
  );
}
