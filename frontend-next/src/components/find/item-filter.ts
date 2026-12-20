import type { DataViewState, FacetChoice } from '@/components/data-view/data-view';
import { checkedOf } from '@/components/data-view-toolbar/data-view-toolbar-model';
import type { ItemFilter } from '@/graphql/generated';
import type { Workflow } from '@/lib/workflow';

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

/** The highest rank of a container type (`config.MaxContainerRank` of the CLI). */
const MAX_CONTAINER_RANK = 3;

/**
 * What a Yes/No field lets through: `true` only Yes, `false` only No, `undefined` both (no filter), `null` neither (both boxes unchecked,
 * so nothing matches).
 */
function yesNo(choice: FacetChoice | undefined): boolean | null | undefined {
  const shown = checkedOf(choice, YES_NO);
  if (shown.length === YES_NO.length) return undefined;
  return shown.length === 0 ? null : shown[0] === YES;
}

/**
 * The rule of `lif list --ready` and `lif next` (`ApplyReadyFilter` in `pkg/itemgraph/filters.go`), as the fields of ItemFilter the server
 * already has: not blocked (`isBlocked` is the blocked set of the server, an ancestor's blocker included), no scrapped or completed ancestor
 * (`excludeImplicitTerminal`), no archive status, and no container type (rank 1 to 3). The CLI also names the statuses in-progress and draft;
 * the web reads them as the open statuses other than the default one, so a renamed workflow keeps working. A different default for an open
 * status (a custom `review` status) therefore reads as not ready here and ready in the CLI.
 */
export function readyFilter(workflow: Workflow): ItemFilter {
  return {
    isBlocked: false,
    excludeImplicitTerminal: true,
    excludeStatus: workflow.statuses.filter((s) => s.archive || s.name !== workflow.defaults.status).map((s) => s.name),
    excludeType: workflow.types.filter((t) => t.rank !== null && t.rank >= 1 && t.rank <= MAX_CONTAINER_RANK).map((t) => t.name)
  };
}

/** A filter no item passes: no item has the status "" (the server reads a value it does not know as "none"). */
const NOTHING: ItemFilter = { status: [''] };

const union = (a: readonly string[] | null | undefined, b: readonly string[]) => [...new Set([...(a ?? []), ...b])];

/**
 * The server filter of a view: the one place that turns what a person set into `ItemFilter`. `undefined` when nothing is set, so
 * the view opens no ID-set subscription and shows every row. The server judges: the client never filters by itself.
 * "No value" (`""`) is not a value the server can match, so it is left out. Settings that cannot all hold (Ready with Blocked: Yes,
 * or a Yes/No field with neither box checked) give a filter that finds nothing.
 */
export function toItemFilter(state: DataViewState, workflow: Workflow): ItemFilter | undefined {
  const filter: ItemFilter = {};
  const search = state.search.trim();
  if (search !== '') filter.search = search;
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
  if (blocked === null || blocking === null || (state.ready && blocked === true)) return NOTHING;
  if (state.ready) {
    const ready = readyFilter(workflow);
    Object.assign(filter, ready, { excludeStatus: union(filter.excludeStatus, ready.excludeStatus!), excludeType: union(filter.excludeType, ready.excludeType!) });
  } else if (blocked !== undefined) filter.isBlocked = blocked;
  if (blocking !== undefined) {
    if (blocking) filter.hasBlocking = true;
    else filter.noBlocking = true;
  }
  if (state.scope !== null) filter.descendantsOf = state.scope;
  return Object.keys(filter).length > 0 ? filter : undefined;
}
