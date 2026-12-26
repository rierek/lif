import type { DataViewState, FacetChoice } from '@/components/data-view/data-view';
import { checkedOf } from '@/components/data-view-toolbar/data-view-toolbar-model';
import type { ItemFilter } from '@/graphql/generated';
import { searchFilter } from '@/lib/search-places';

/** The data-view field (column) ids the server can filter on by value lists, with the ItemFilter fields that take their values. */
const LIST_FIELDS = {
  status: { include: 'status', exclude: 'excludeStatus' },
  type: { include: 'type', exclude: 'excludeType' },
  priority: { include: 'priority', exclude: 'excludePriority' },
  tags: { include: 'tags', exclude: 'excludeTags' }
} as const;

/** The values of the Blocked and Blocking fields. */
export const YES = 'Yes';
export const NO = 'No';
const YES_NO = [YES, NO];

/** Every field id the server can filter on: the value lists and the two Yes/No fields (Blocked, Blocking). */
export const FACET_FIELDS: readonly string[] = [...Object.keys(LIST_FIELDS), 'blocked', 'blocking'];

/**
 * What a Yes/No field lets through: `true` only Yes, `false` only No, `undefined` both (no filter), `null` neither (both boxes unchecked,
 * so nothing matches).
 */
function yesNo(choice: FacetChoice | undefined): boolean | null | undefined {
  const shown = checkedOf(choice, YES_NO);
  if (shown.length === YES_NO.length) return undefined;
  return shown.length === 0 ? null : shown[0] === YES;
}

/** A filter no item passes: nothing has a parent and none at the same time. */
const NOTHING: ItemFilter = { hasParent: true, noParent: true };

/**
 * The server filter of a view: the one place that turns what a person set into `ItemFilter`. `undefined` when nothing is set, so
 * the view opens no ID-set subscription and shows every row. The server judges: the client never filters by itself.
 * Ready is one field, `ready: true`: the server runs the rule of `lif list --ready` (`ApplyReadyFilter`), ancestors and the
 * configured statuses included. "No value" (`""`) is not a value the server can match, so it is left out. A Yes/No field with neither
 * box checked finds nothing; Ready with Blocked: Yes finds nothing on the server.
 */
export function toItemFilter(state: DataViewState): ItemFilter | undefined {
  const filter: ItemFilter = {};
  const search = state.search.trim();
  if (search !== '') Object.assign(filter, searchFilter(search, state.searchIn));
  for (const [field, names] of Object.entries(LIST_FIELDS)) {
    const choice = state.facets[field];
    if (!choice) continue;
    const include = choice.include.filter((v) => v !== '');
    const exclude = choice.exclude.filter((v) => v !== '');
    if (include.length > 0) filter[names.include] = include;
    if (exclude.length > 0) filter[names.exclude] = exclude;
  }
  const blocked = yesNo(state.facets.blocked);
  const blocking = yesNo(state.facets.blocking);
  if (blocked === null || blocking === null) return NOTHING;
  if (state.ready) filter.ready = true;
  if (blocked !== undefined) filter.isBlocked = blocked;
  if (blocking !== undefined) {
    if (blocking) filter.hasBlocking = true;
    else filter.noBlocking = true;
  }
  if (state.scope !== null) filter.descendantsOf = state.scope;
  return Object.keys(filter).length > 0 ? filter : undefined;
}
