/**
 * The order of items, the same as `pkg/item/sort_keys.go`: `pkg/item/testdata/order-fixture.json` states it and
 * both the Go and the vitest side read that file. A change here is a change there.
 */

export interface OrderConfig {
  /** Status, priority and type names in rank order. A name outside its list ranks after the listed ones. */
  statuses: readonly string[];
  priorities: readonly string[];
  types: readonly string[];
  /** Stands in for an item without priority: `createDefaults.priority`, which the server resolves with the Go sorter. */
  defaultPriority: string;
  /** The IDs the server judges blocked: what the key `blocked` of a view sorts by. */
  blocked?: ReadonlySet<string>;
}

export interface Orderable {
  id: string;
  title: string;
  status: string;
  type: string;
  priority?: string | null;
  tags?: readonly string[];
  order?: string | null;
  parentId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** `default-flat` is `default` without manual order, for lists across parents. */
export type OrderKey = 'default' | 'default-flat' | 'order' | 'priority' | 'updated' | 'created' | 'title' | 'status' | 'id';

const ORDER_KEYS: ReadonlySet<string> = new Set<OrderKey>(['default', 'default-flat', 'order', 'priority', 'updated', 'created', 'title', 'status', 'id']);
export const isOrderKey = (key: string): key is OrderKey => ORDER_KEYS.has(key);

type Compare<T> = (a: T, b: T) => number;
const cmp = <V extends string | number>(a: V, b: V) => (a < b ? -1 : a > b ? 1 : 0);
const rankOf = (list: readonly string[]) => {
  const pos = new Map(list.map((name, i) => [name, i]));
  return (name: string) => pos.get(name) ?? list.length;
};

/** A row with the values the comparisons read, computed once: a sort compares each row about log n times. */
interface Keyed<T> {
  item: T;
  id: string;
  status: number;
  priority: number;
  type: number;
  title: string;
  tags: string;
  /** 0 when blocked, 1 when not. */
  blocked: number;
  order: string;
  parentId: string;
  createdAt: number | null;
  updatedAt: number | null;
}

/** Items with an order first, by it; the rest after. */
function compareManual(a: Keyed<unknown>, b: Keyed<unknown>): number {
  return a.order !== '' && b.order === '' ? -1 : a.order === '' && b.order !== '' ? 1 : cmp(a.order, b.order);
}

// The comparisons chain with `||`: each returns -1, 0 or 1, so the next runs only on a tie and nothing is allocated.
const byTitle = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.title, b.title);
const byPriority = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.priority, b.priority);
const byStatus = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.status, b.status);
const byRest = (a: Keyed<unknown>, b: Keyed<unknown>) => byPriority(a, b) || cmp(a.type, b.type) || byTitle(a, b);

// Newest first; a missing time last.
const newest = (get: (k: Keyed<unknown>) => number | null): Compare<Keyed<unknown>> => (a, b) => {
  const [x, y] = [get(a), get(b)];
  return x === null || y === null ? (x === y ? 0 : x === null ? 1 : -1) : cmp(y, x);
};

const COMPARES: Record<Exclude<OrderKey, 'order'>, Compare<Keyed<unknown>>> = {
  default: (a, b) => byStatus(a, b) || compareManual(a, b) || byRest(a, b),
  'default-flat': (a, b) => byStatus(a, b) || byRest(a, b),
  priority: byPriority,
  updated: newest((k) => k.updatedAt),
  created: newest((k) => k.createdAt),
  title: byTitle,
  status: byStatus,
  id: () => 0
};

/** The rows with the values the comparisons read. */
function keyedRows<T extends Orderable>(items: readonly T[], config: OrderConfig): Keyed<T>[] {
  const status = rankOf(config.statuses);
  const priority = rankOf(config.priorities);
  const type = rankOf(config.types);
  const fallback = config.defaultPriority;
  const time = (at: string | null | undefined) => (at ? Date.parse(at) : null);
  return items.map((item) => ({
    item,
    id: item.id,
    status: status(item.status),
    priority: priority(item.priority || fallback),
    type: type(item.type),
    title: item.title.toLowerCase(),
    tags: (item.tags ?? []).join(', ').toLowerCase(),
    blocked: config.blocked?.has(item.id) ? 0 : 1,
    order: item.order ?? '',
    parentId: item.parentId ?? '',
    createdAt: time(item.createdAt),
    updatedAt: time(item.updatedAt)
  }));
}

/** A sorted copy of `items`; `desc` reverses the finished order. Every key ends on the ID. */
export function sortItems<T extends Orderable>(items: readonly T[], key: OrderKey, desc: boolean, config: OrderConfig): T[] {
  const keyed = keyedRows(items, config);

  let out: Keyed<T>[];
  if (key === 'order') {
    // Order is a fractional index per parent: siblings sort together, groups by their first member in the input.
    const groups = new Map<string, Keyed<T>[]>();
    for (const k of keyed) {
      const group = groups.get(k.parentId);
      if (group) group.push(k);
      else groups.set(k.parentId, [k]);
    }
    out = [...groups.values()].flatMap((group) => group.sort((a, b) => compareManual(a, b) || byTitle(a, b) || cmp(a.id, b.id)));
  } else {
    const compare = COMPARES[key];
    out = keyed.sort((a, b) => compare(a, b) || cmp(a.id, b.id));
  }
  if (desc) out.reverse();
  return out.map((k) => k.item);
}

/** What the view sorts by. */
export interface SortKey {
  id: string;
  desc: boolean;
}

// The keys of the page's own sort beyond the order keys: the type (by its rank), the tags (as text), the ID (as text), the
// Blocked mark.
const byType = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.type, b.type);
const byBlocked = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.blocked, b.blocked);
const byTags = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.tags, b.tags);
const byId = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.id, b.id);
// A time key reads like any other key: ascending is old to new (the order keys `updated` and `created` of the Go side are newest first).
// A missing time sorts last when ascending.
const oldest = (get: (k: Keyed<unknown>) => number | null): Compare<Keyed<unknown>> => (a, b) => {
  const [x, y] = [get(a), get(b)];
  return x === null || y === null ? (x === y ? 0 : x === null ? 1 : -1) : cmp(x, y);
};
const KEY_COMPARES: Record<string, Compare<Keyed<unknown>> | undefined> = {
  ...COMPARES,
  updated: oldest((k) => k.updatedAt),
  created: oldest((k) => k.createdAt),
  id: byId,
  type: byType,
  tags: byTags,
  blocked: byBlocked
};

const isMark = (key: SortKey) => key.id === 'blocked';

/** Can the page sort by this key? The manual order (`order`) needs its own grouping and stands alone. */
const hasCompare = (key: SortKey) => Object.hasOwn(KEY_COMPARES, key.id);

/**
 * A sorted copy of `rows` by every key in turn: the next key breaks the ties of the one before, each key runs in its own
 * direction, and the ID breaks what is left, in the direction of the first key. A mark (Blocked) has a value or none: the
 * marked rows lead in both directions, and rows a sort with a mark leaves tied keep the order they come in.
 */
function sortByKeys<T extends Orderable>(rows: readonly T[], sort: readonly SortKey[], config: OrderConfig): T[] {
  const chain = sort.map((key) => [KEY_COMPARES[key.id]!, key.desc && !isMark(key) ? -1 : 1] as const);
  const last = sort.some(isMark) ? 0 : sort[0]?.desc ? -1 : 1;
  return keyedRows(rows, config)
    .sort((a, b) => {
      for (const [compare, sign] of chain) {
        const c = compare(a, b);
        if (c !== 0) return sign * c;
      }
      return last * cmp(a.id, b.id);
    })
    .map((k) => k.item);
}

/** `default-flat` without the manual order, in words: the order without a sort key, and between rows with the same Blocked mark. */
export const FLAT_ORDER = 'status, priority, type, title';

/**
 * The rows of a view in the order a person chose: the order the list shows, and the only place that makes it. A key the page
 * does not know (an old or hand-made address) is skipped. Without a sort the server's order stands while a search is on
 * (relevance), else the order is `default-flat`.
 */
export function orderRows<T extends Orderable>(rows: readonly T[], sort: readonly SortKey[], searching: boolean, config: OrderConfig): T[] {
  const lead = sort[0];
  if (lead?.id === 'order') return sortItems(rows, 'order', lead.desc, config);
  const keys = sort.filter(hasCompare);
  if (keys.length > 0 && !keys.some(isMark)) return sortByKeys(rows, keys, config);
  const given = searching ? [...rows] : sortItems(rows, 'default-flat', false, config);
  return keys.length > 0 ? sortByKeys(given, keys, config) : given;
}

/** The keys of `sort` that name an order: the manual order stands alone, and a key `orderRows` does not know is none. */
export const knownSort = <K extends SortKey>(sort: readonly K[]): K[] => (sort.length === 1 && sort[0]!.id === 'order' ? [...sort] : sort.filter(hasCompare));

/** A sort `orderRows` carries out: the manual order, or keys it knows. */
export const isOwnSort = (sort: readonly SortKey[]) => sort[0]?.id === 'order' || sort.some(hasCompare);

/** What the comparisons read of a workflow. */
export const orderConfig = (workflow: { statuses: readonly { name: string }[]; priorities: readonly { name: string }[]; types: readonly { name: string }[]; defaults: { priority: string } }): OrderConfig => ({
  statuses: workflow.statuses.map((entry) => entry.name),
  priorities: workflow.priorities.map((entry) => entry.name),
  types: workflow.types.map((entry) => entry.name),
  defaultPriority: workflow.defaults.priority
});

/** The items `placeItem` orders together with `item` (the same parent and status), itself among them, in the default order. `rows` hold no archived item. */
export function siblingGroup<T extends Orderable>(rows: ReadonlyMap<string, T>, item: T, config: OrderConfig): T[] {
  const group: T[] = [];
  for (const row of rows.values()) if (row.status === item.status && (row.parentId ?? '') === (item.parentId ?? '')) group.push(row);
  return sortItems(group, 'default', false, config);
}

/** The place of an item in its sibling group: `at` counts from 1. */
export interface Place {
  at: number;
  of: number;
}

/** The place of each of the siblings `sorted` (in the default order, one parent) among those of its status. */
export function siblingPlaces(sorted: readonly { id: string; status: string }[]): Map<string, Place> {
  const sizes = new Map<string, number>();
  const at = sorted.map((item) => {
    const next = (sizes.get(item.status) ?? 0) + 1;
    sizes.set(item.status, next);
    return next;
  });
  return new Map(sorted.map((item, i) => [item.id, { at: at[i]!, of: sizes.get(item.status)! }]));
}
