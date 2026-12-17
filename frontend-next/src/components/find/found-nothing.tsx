import type { DataViewState } from '@/components/data-view/data-view';
import { clearFilters, isFiltered } from '@/components/facets/facet-state';
import { BUTTON } from './styles';

/**
 * What the table shows when a search or filter finds no item: what was asked, a button to drop the search, and, when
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
