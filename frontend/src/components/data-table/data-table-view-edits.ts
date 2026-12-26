import { MAX_SORT, type TableView } from "./data-table-model"

// What the menus of a column header and the column settings change in the view. The menus load on the first press of a trigger;
// kept in their own file, this code goes with them and stays out of the first load.

/** The view with one facet set; no values remove the column from the filter. */
export function withFacet(view: TableView, id: string, values: readonly string[]): TableView {
  const { [id]: _old, ...others } = view.filter
  return { ...view, filter: values.length ? { ...others, [id]: [...values] } : others }
}

/** Hide or show a column. A hidden column drops its filter, so no filter acts unseen. */
export function withHidden(view: TableView, id: string, hide: boolean): TableView {
  const hidden = hide ? [...new Set([...view.hidden, id])] : view.hidden.filter((h) => h !== id)
  return hide ? { ...withFacet(view, id, []), hidden } : { ...view, hidden }
}

/** Sort by this column alone; `null` removes the sort. */
export const withSortOnly = (view: TableView, id: string, desc: boolean | null): TableView => ({
  ...view,
  sort: desc === null ? [] : [{ id, desc }],
})

/** Add the column as the last key, ascending; when it is a key already, flip its direction. At `MAX_SORT` keys nothing is added. */
export function withSortThen(view: TableView, id: string): TableView {
  if (view.sort.some((k) => k.id === id)) return { ...view, sort: view.sort.map((k) => (k.id === id ? { ...k, desc: !k.desc } : k)) }
  return view.sort.length >= MAX_SORT ? view : { ...view, sort: [...view.sort, { id, desc: false }] }
}
