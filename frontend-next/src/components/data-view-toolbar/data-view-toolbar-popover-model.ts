import { facets as countFacets, filterRows, type Column } from "@/components/data-table/data-table"
import { MAX_SORT, toTableView, withoutExcluded, type DataViewState } from "@/components/data-view/data-view"
import { domainOf, filterable, withChoice } from "./data-view-toolbar-model"

// What the filter and sort popovers compute. The popovers load on the first press of a trigger; kept in their own file,
// this code goes with them and stays out of the first load.

/** A value of one field with the rows that carry it. */
export interface FieldValue {
  value: string
  count: number
}

/**
 * The state in which exactly `checked` of `domain` show. The unchecked values become the field's exclude list and the include list
 * empties, so the choice reads the same way every time. All checked: no choice, the field has no chip.
 */
export function withChecked(state: DataViewState, id: string, domain: readonly string[], checked: readonly string[]): DataViewState {
  return withChoice(state, id, { include: [], exclude: domain.filter((v) => !checked.includes(v)) })
}

/**
 * The values of one field with their counts: the rows that match the search and the other fields' choices and carry the value.
 * The field's own choice does not count, so a value you excluded still shows what you would get back. The list holds every value
 * of all rows, with count 0 where nothing matches, and every chosen value even when no row has it. A hidden column has no values.
 * With `searched` the host has already applied the search to `rows`, so the text in `state.search` is not applied again.
 */
export function fieldValues<T>(rows: readonly T[], state: DataViewState, columns: readonly Column<T>[], id: string, searched = false): FieldValue[] {
  const [column] = filterable(columns, state.hidden).filter((c) => c.id === id)
  if (!column) return []
  const rest = Object.fromEntries(Object.entries(state.facets).filter(([key]) => key !== id))
  const { filter } = toTableView({ ...state, facets: rest })
  const kept = filterRows(withoutExcluded(rows, rest, columns), { search: searched ? "" : state.search, filter, sort: [], hidden: state.hidden }, columns)
  const hits = new Map(countFacets(kept, {}, [column])[0]?.options)
  return domainOf(rows, columns, state, id).map((value) => ({ value, count: hits.get(value) ?? 0 }))
}

/** The columns a sort key may still pick: every column that no other key uses, except a flag. `index` is the key being edited (or `state.sort.length` for a new one). */
export const freeSortColumns = <T>(state: DataViewState, columns: readonly Column<T>[], index: number): Column<T>[] =>
  columns.filter((c) => !c.flag && !state.sort.some((key, i) => i !== index && key.id === c.id))

/** A new last key on the first free column, ascending; unchanged at the limit or when no column is free. */
export function addSortKey<T>(state: DataViewState, columns: readonly Column<T>[]): DataViewState {
  const next = freeSortColumns(state, columns, state.sort.length)[0]
  return state.sort.length >= MAX_SORT || !next ? state : { ...state, sort: [...state.sort, { id: next.id, desc: false }] }
}

/** Replace the key at `index`. */
export const setSortKey = (state: DataViewState, index: number, key: { id: string; desc: boolean }): DataViewState => ({
  ...state,
  sort: state.sort.map((k, i) => (i === index ? key : k)),
})

/** Move the key at `index` by `by` places (-1 up, +1 down); unchanged at the ends. */
export function moveSortKey(state: DataViewState, index: number, by: -1 | 1): DataViewState {
  const to = index + by
  if (to < 0 || to >= state.sort.length) return state
  const sort = [...state.sort]
  ;[sort[index], sort[to]] = [sort[to]!, sort[index]!]
  return { ...state, sort }
}

export const removeSortKey = (state: DataViewState, index: number): DataViewState => ({ ...state, sort: state.sort.filter((_, i) => i !== index) })
