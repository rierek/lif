import type { DataViewState } from '@/components/data-view/data-view';
import { clearFilters, isFiltered } from '@/components/find/facet-state';
import { useOpenView } from '@/components/saved-views/store';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SEARCH_PLACES, isEverywhere, placeWords } from '@/lib/search-places';
import { useFindPending } from '@/lib/use-find';

/**
 * What the table shows when a search or filter finds no item: the headline, a sentence that names what was asked and how many items were
 * searched, and the way out. Without an open saved view one button takes the narrowing away: Clear search while there is search text,
 * else Clear all (the toolbar's reset). With one it names the view, and offers "Edit filter" (or Clear search for a view that only
 * searches) and, while the list differs from it, "Discard changes". A search that did not look everywhere names its places and offers
 * "Search everywhere" (beans-6j62). While the server has not answered it shows nothing: "nothing" is not known yet.
 */
interface FoundNothingProps {
  /** The view that found nothing: its search text and what else narrows it. */
  state: DataViewState;
  /** The number of items the page knows (the total the toolbar shows), also when a scope is set. */
  total: number;
  /** Applies the view without the search, without the filters, or with the search everywhere. */
  onChange: (state: DataViewState) => void;
  /** With this, a search that found nothing also offers to search the archive for the same text. */
  onSearchArchive?: (text: string) => void;
}

export function FoundNothing({ state, total, onChange, onSearchArchive }: FoundNothingProps) {
  const { view, changed, open } = useOpenView();
  const pending = useFindPending();
  if (pending) return null;
  const text = state.search.trim();
  const items = `${total} ${total === 1 ? 'item' : 'items'}`;
  const limited = text !== '' && !isEverywhere(state.searchIn);
  const searchEverywhere = limited && (
    <Button appearance="outline" data-testid="search-everywhere" onClick={() => onChange({ ...state, searchIn: [...SEARCH_PLACES] })}>
      Search everywhere
    </Button>
  );
  const clearSearch = (
    <Button appearance="outline" data-testid="clear-search" onClick={() => onChange({ ...state, search: '' })}>
      Clear search
    </Button>
  );
  const searchArchive = text !== '' && onSearchArchive && (
    <Button appearance="outline" onClick={() => onSearchArchive(text)}>
      Search the archive
    </Button>
  );
  if (view) {
    const onlySearch = text !== '' && !isFiltered({ ...state, search: '' });
    return (
      <EmptyState
        data-testid="found-nothing"
        title="No items found"
        message={`Nothing in ${items} matches ${changed ? 'your changes to ' : ''}“${view.name}”.${limited ? ` It searches in ${placeWords(state.searchIn)}.` : ''}`}
        actions={
          <>
            {searchEverywhere}
            {changed && (
              <Button appearance="outline" onClick={() => open(view)}>
                Discard changes
              </Button>
            )}
            {onlySearch && !changed ? (
              clearSearch
            ) : (
              // The Filter menu is the toolbar's: its button opens it and the focus goes into it.
              <Button appearance="outline" onClick={() => document.querySelector<HTMLElement>('[data-slot=data-view-toolbar] button[aria-label^="Filter"]')?.click()}>
                Edit filter
              </Button>
            )}
          </>
        }
      />
    );
  }
  return (
    <EmptyState
      data-testid="found-nothing"
      title="No items found"
      message={text === '' ? `Nothing in ${items} matches the filters.` : <>Nothing in {items} matches <q className="font-semibold">{text}</q>{limited && ` in ${placeWords(state.searchIn)}`}.</>}
      actions={
          text !== '' ? (
          <>
            {searchEverywhere}
            {clearSearch}
            {searchArchive}
          </>
        ) : (
          <Button appearance="outline" data-testid="found-nothing-clear-filters" onClick={() => onChange(clearFilters(state))}>
            Clear all
          </Button>
        )
      }
    />
  );
}
