import type { DataViewState } from '@/components/data-view/data-view';
import type { ItemFilter } from '@/graphql/generated';

/** The data-view field (column) ids the server can filter on, with the ItemFilter fields that take their values. */
export const FACET_FIELDS = {
  status: { include: 'status', exclude: 'excludeStatus' },
  type: { include: 'type', exclude: 'excludeType' },
  priority: { include: 'priority', exclude: 'excludePriority' },
  tags: { include: 'tags', exclude: 'excludeTags' }
} as const;

/**
 * The server filter of a view: the one place that turns what a person set into `ItemFilter`. `undefined` when nothing is set, so
 * the view opens no ID-set subscription and shows every row. The server judges: the client never filters by itself.
 * "No value" (`""`) is not a value the server can match, so it is left out.
 */
export function toItemFilter(state: DataViewState): ItemFilter | undefined {
  const filter: ItemFilter = {};
  const search = state.search.trim();
  if (search !== '') filter.search = search;
  for (const [field, names] of Object.entries(FACET_FIELDS)) {
    const choice = state.facets[field];
    if (!choice) continue;
    const include = choice.include.filter((v) => v !== '');
    const exclude = choice.exclude.filter((v) => v !== '');
    if (include.length > 0) filter[names.include] = include;
    if (exclude.length > 0) filter[names.exclude] = exclude;
  }
  if (state.blocked) filter.isBlocked = true;
  if (state.blocking) filter.hasBlocking = true;
  if (state.scope !== null) filter.descendantsOf = state.scope;
  return Object.keys(filter).length > 0 ? filter : undefined;
}
