import type { DataViewState } from '@/components/data-view/data-view';
import { clearFilters } from '@/components/find/facet-state';
import { BUTTON } from './styles';

/**
 * What the table shows when a search or filter finds no item: a headline, one sentence that names what was asked and how many items
 * were searched, and the one action that undoes it: the search text if there is some, else the filters.
 */
export function FoundNothing({ state, total, onChange }: { state: DataViewState; total: number; onChange: (state: DataViewState) => void }) {
  const text = state.search.trim();
  const searched = `${total} ${total === 1 ? 'item' : 'items'}`;
  return (
    <div data-testid="found-nothing" className="flex flex-col items-start gap-3 p-6 text-sm text-text">
      <h2 className="text-base leading-6 font-semibold">No items found</h2>
      <p className="text-text-muted">
        {text === '' ? (
          `Nothing in ${searched} matches the filters.`
        ) : (
          <>
            Nothing in {searched} matches <q className="font-semibold">{text}</q>.
          </>
        )}
      </p>
      {text !== '' ? (
        <button type="button" data-testid="clear-search" onClick={() => onChange({ ...state, search: '' })} className={BUTTON}>
          Clear search
        </button>
      ) : (
        <button type="button" data-testid="found-nothing-clear-filters" onClick={() => onChange(clearFilters(state))} className={BUTTON}>
          Clear filters
        </button>
      )}
    </div>
  );
}
