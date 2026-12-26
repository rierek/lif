// The order of the columns of a view: the default one, the order a person saved in the address, and the move of one column.
import { groupByStatus, type GlyphEntry, type Workflow } from './workflow';

/**
 * The default order of the Board: the open statuses before the first finished one reversed (the configured list starts with the most
 * urgent), then the open ones after it and the finished ones as configured, then those the configuration lacks, as given (by name).
 */
function flowOrder(statuses: readonly GlyphEntry[]): GlyphEntry[] {
  const known = statuses.filter((status) => status.known);
  const done = known.findIndex((status) => status.archive);
  const before = done < 0 ? known.length : done;
  return [
    ...known.slice(0, before).reverse(),
    ...known.slice(before).filter((status) => !status.archive),
    ...known.filter((status) => status.archive),
    ...statuses.filter((status) => !status.known)
  ];
}

/**
 * `defaults` in the order of `saved`. A column `saved` lacks goes behind its default left neighbour; a name `saved` holds beyond them
 * stays where it is, so the address keeps it: a view skips what it does not know.
 */
export function mergeOrder(defaults: readonly string[], saved: readonly string[]): readonly string[] {
  if (saved.length === 0) return defaults;
  const order = [...saved];
  defaults.forEach((name, at) => {
    if (!order.includes(name)) order.splice(at === 0 ? 0 : order.indexOf(defaults[at - 1]!) + 1, 0, name);
  });
  return order;
}

/** `order` with `id` moved past the next `shown` column in the direction of `step`; the others keep their places. */
export function moveColumn(order: readonly string[], id: string, step: 1 | -1, shown: readonly string[]): readonly string[] {
  const other = shown[shown.indexOf(id) + step];
  if (other === undefined) return order;
  const next = order.filter((name) => name !== id);
  next.splice(next.indexOf(other) + (step > 0 ? 1 : 0), 0, id);
  return next;
}

/** What the address holds of `order`: nothing while it is the default. */
export const writtenOrder = (order: readonly string[], defaults: readonly string[]): readonly string[] =>
  order.length === defaults.length && order.every((name, at) => name === defaults[at]) ? [] : order;

/** The statuses of the Board's columns in the order of the view (`statusorder` of the address), with the order to move in. */
export function statusColumnsOf(workflow: Workflow, rows: Iterable<{ status: string }>, saved: readonly string[]) {
  const flow = flowOrder(groupByStatus(workflow, rows).map((section) => section.status));
  const byName = new Map(flow.map((status) => [status.name, status]));
  const defaults = [...byName.keys()];
  const order = mergeOrder(defaults, saved);
  return { statuses: order.flatMap((name) => byName.get(name) ?? []), order, defaults };
}
