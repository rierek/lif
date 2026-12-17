import type { DataViewState } from '@/components/data-view/data-view';
import { BUTTON } from './styles';

interface KeyText {
  title: string;
  /** What ascending and descending mean for the key. */
  up: string;
  down: string;
}

const KEYS: Record<string, KeyText> = {
  order: { title: 'Manual order', up: 'First to last', down: 'Last to first' },
  priority: { title: 'Priority', up: 'Highest first', down: 'Lowest first' },
  updated: { title: 'Updated', up: 'Newest first', down: 'Oldest first' },
  created: { title: 'Created', up: 'Newest first', down: 'Oldest first' },
  title: { title: 'Title', up: 'A to Z', down: 'Z to A' },
  relevance: { title: 'Relevance', up: 'Best first', down: 'Worst first' }
};

/** Without a search the start of the list is the default order, which has no direction. */
const DEFAULT: KeyText = { title: 'Default', up: '', down: '' };

/**
 * Sort key and direction of the view. The key is the first key of the view's `sort`; the start view (no sort) is the
 * default order, or relevance while a search is on.
 */
export function SortControl({ state, onChange }: { state: DataViewState; onChange: (state: DataViewState) => void }) {
  const searching = state.search.trim() !== '';
  const lead = state.sort[0];
  const id = lead === undefined || (lead.id === 'relevance' && !searching) ? '' : lead.id;
  // The start value is relevance while searching: there the empty sort is the server's order.
  const shown = id === '' && searching ? 'relevance' : id;
  const text = shown === '' ? DEFAULT : (KEYS[shown] ?? { title: shown, up: 'Ascending', down: 'Descending' });
  const desc = lead?.desc ?? false;

  const set = (key: string, down: boolean) => {
    const empty = key === '' || (key === 'relevance' && !down);
    // The keys after the first stay: a URL can carry more than the control shows.
    onChange({ ...state, sort: empty ? [] : [{ id: key, desc: down }, ...state.sort.slice(1).filter((k) => k.id !== key)] });
  };
  // Manual order is per parent: it means nothing in a flat table, so the table offers the default order instead.
  const keys = [searching ? 'relevance' : '', ...Object.keys(KEYS).filter((key) => key !== 'relevance' && !(key === 'order' && state.mode === 'table'))];
  if (!keys.includes(shown)) keys.push(shown);
  const label = (key: string) => (key === '' ? DEFAULT.title : (KEYS[key]?.title ?? key));

  return (
    <div className="flex items-center gap-2 text-sm text-text">
      <label className="flex items-center gap-2">
        <span className="text-text-muted">Sort</span>
        <select
          data-testid="sort"
          className={`${BUTTON} bg-transparent`}
          value={shown}
          onChange={(event) => set(event.target.value, false)}
        >
          {keys.map((key) => (
            <option key={key} value={key}>
              {label(key)}
            </option>
          ))}
        </select>
      </label>
      {text.up !== '' && (
        <button type="button" data-testid="sort-direction" data-desc={desc} className={BUTTON} onClick={() => set(shown, !desc)}>
          {desc ? text.down : text.up}
        </button>
      )}
    </div>
  );
}
