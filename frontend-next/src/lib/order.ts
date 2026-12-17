/**
 * The order of items, the same as `pkg/item/sort_keys.go`: `pkg/item/testdata/order-fixture.json` states it and
 * both the Go and the vitest side read that file. A change here is a change there.
 */

export interface OrderConfig {
  /** Status, priority and type names in rank order. A name outside its list ranks after the listed ones. */
  statuses: readonly string[];
  priorities: readonly string[];
  types: readonly string[];
  /** Stands in for an item without priority. */
  defaultPriority: string;
}

export interface Orderable {
  id: string;
  title: string;
  status: string;
  type: string;
  priority?: string | null;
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

/**
 * The priority that stands in for none: the wanted name if listed, else the first listed. The server has one more
 * fallback between the two; the client takes the wanted name from the project file (`createDefaults`) and names none itself.
 */
function listedDefault(list: readonly string[], want: string): string {
  return list.includes(want) ? want : (list[0] ?? '');
}

/** A row with the values the comparisons read, computed once: a sort compares each row about log n times. */
interface Keyed<T> {
  item: T;
  id: string;
  status: number;
  priority: number;
  type: number;
  title: string;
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

/** A sorted copy of `items`; `desc` reverses the finished order. Every key ends on the ID. */
export function sortItems<T extends Orderable>(items: readonly T[], key: OrderKey, desc: boolean, config: OrderConfig): T[] {
  const status = rankOf(config.statuses);
  const priority = rankOf(config.priorities);
  const type = rankOf(config.types);
  const fallback = listedDefault(config.priorities, config.defaultPriority);
  const time = (at: string | null | undefined) => (at ? Date.parse(at) : null);

  const keyed: Keyed<T>[] = items.map((item) => ({
    item,
    id: item.id,
    status: status(item.status),
    priority: priority(item.priority || fallback),
    type: type(item.type),
    title: item.title.toLowerCase(),
    order: item.order ?? '',
    parentId: item.parentId ?? '',
    createdAt: time(item.createdAt),
    updatedAt: time(item.updatedAt)
  }));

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

/**
 * The rows of a view in the order a person chose. Without a sort the server's order stands while a search is on
 * (relevance), else the order is `default-flat`. `relevance` is the server's order too, and it counts only while a
 * search is on. A key the order lacks (a column such as the type) leaves the default order for the table to sort.
 */
export function orderRows<T extends Orderable>(rows: readonly T[], sort: readonly SortKey[], searching: boolean, config: OrderConfig): T[] {
  const lead = sort[0];
  if (lead && isOrderKey(lead.id)) return sortItems(rows, lead.id, lead.desc, config);
  if (searching) return lead?.id === 'relevance' && lead.desc ? [...rows].reverse() : [...rows];
  return sortItems(rows, 'default-flat', false, config);
}

/** The sort the page handles itself; the table gets none, so it keeps the order it was given. */
export const isOwnSort = (sort: readonly SortKey[]) => sort[0] !== undefined && (isOrderKey(sort[0].id) || sort[0].id === 'relevance');
