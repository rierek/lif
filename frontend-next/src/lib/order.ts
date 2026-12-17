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

// The keys of the page's own sort beyond the order keys: the type (by its rank), the tags (as text), the ID (as text).
const byType = (a: Keyed<unknown>, b: Keyed<unknown>) => cmp(a.type, b.type);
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
  order: undefined
};

/** Can the page sort by this key? The manual order (`order`) needs its own grouping and stands alone. */
const hasCompare = (id: string) => KEY_COMPARES[id] !== undefined;

/**
 * A sorted copy of `rows` by every key in turn: the next key breaks the ties of the one before, each key runs in its own
 * direction, and the ID breaks what is left, in the direction of the first key.
 */
function sortByKeys<T extends Orderable>(rows: readonly T[], sort: readonly SortKey[], config: OrderConfig): T[] {
  const chain = sort.map((key) => [KEY_COMPARES[key.id]!, key.desc ? -1 : 1] as const);
  const last = sort[0]?.desc ? -1 : 1;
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

/**
 * The rows of a view in the order a person chose. Without a sort the server's order stands while a search is on
 * (relevance), else the order is `default-flat`. A sort by a key the page does not know (a column such as the
 * status colour) leaves the default order for the table to sort.
 */
export function orderRows<T extends Orderable>(rows: readonly T[], sort: readonly SortKey[], searching: boolean, config: OrderConfig): T[] {
  const lead = sort[0];
  if (lead?.id === 'order') return sortItems(rows, 'order', lead.desc, config);
  if (isOwnSort(sort)) return sortByKeys(rows, sort, config);
  if (searching) return [...rows];
  return sortItems(rows, 'default-flat', false, config);
}

/** The sort the page handles itself, whole; the table gets none, so it keeps the order it was given. */
export const isOwnSort = (sort: readonly SortKey[]) => sort.length > 0 && (sort[0]!.id === 'order' || sort.every((key) => hasCompare(key.id)));
