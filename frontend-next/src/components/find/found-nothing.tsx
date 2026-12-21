import type { DataViewState } from '@/components/data-view/data-view';
import { clearFilters } from '@/components/find/facet-state';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

/**
 * What the table shows when a search or filter finds no item: the headline, a sentence that names what was asked and how many items were
 * searched, and one button that takes the narrowing away: Clear search while there is search text, else Clear all (the toolbar's reset).
 */
interface FoundNothingProps {
  /** The view that found nothing: its search text and what else narrows it. */
  state: DataViewState;
  /** The number of items the page knows (the total the toolbar shows), also when a scope is set. */
  total: number;
  /** Applies the view without the search, or without the filters (the one button). */
  onChange: (state: DataViewState) => void;
}

export function FoundNothing({ state, total, onChange }: FoundNothingProps) {
  const text = state.search.trim();
  const items = `${total} ${total === 1 ? 'item' : 'items'}`;
  return (
    <EmptyState
      data-testid="found-nothing"
      title="No items found"
      message={text === '' ? `Nothing in ${items} matches the filters.` : <>Nothing in {items} matches <q className="font-semibold">{text}</q>.</>}
      actions={
        text !== '' ? (
          <Button appearance="outline" data-testid="clear-search" onClick={() => onChange({ ...state, search: '' })}>
            Clear search
          </Button>
        ) : (
          <Button appearance="outline" data-testid="found-nothing-clear-filters" onClick={() => onChange(clearFilters(state))}>
            Clear all
          </Button>
        )
      }
    />
  );
}
