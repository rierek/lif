import { facets as countFacets, filterRows, type Column } from "@/components/data-table/data-table"
import { MAX_SORT, toTableView, withoutExcluded, type DataViewState, type FacetChoice } from "@/components/data-view/data-view"

/** A value of one field with the rows that carry it. */
export interface FieldValue {
  value: string
  count: number
}

/** What one field holds in a state: its chip. */
export interface Chip {
  field: string
  title: string
  include: string[]
  exclude: string[]
}

const own = (record: DataViewState["facets"], id: string): FacetChoice | undefined => (Object.hasOwn(record, id) ? record[id] : undefined)

/** The state with `choice` for the field; an empty choice drops the entry (an entry holds at least one value). */
function withChoice(state: DataViewState, id: string, choice: FacetChoice): DataViewState {
  const rest = Object.fromEntries(Object.entries(state.facets).filter(([key]) => key !== id))
  return { ...state, facets: choice.include.length || choice.exclude.length ? { ...rest, [id]: choice } : rest }
}

/**
 * Every value a field offers: the values of the rows (the whole `order` of the column, with a hit or not), then any value the
 * choice names that no row has. The values of a hidden column are not asked for here; the filter only lists a column that shows.
 */
export function domainOf<T>(rows: readonly T[], columns: readonly Column<T>[], state: DataViewState, id: string): string[] {
  const column = columns.find((c) => c.id === id)
  const values = column ? (countFacets(rows, {}, [column])[0]?.options ?? []).map(([value]) => value) : []
  const chosen = own(state.facets, id)
  for (const value of [...(chosen?.include ?? []), ...(chosen?.exclude ?? [])]) if (!values.includes(value)) values.push(value)
  return values
}

/**
 * The values of `domain` that show. No choice: all. Exclude values: all but those. Include values (an old link): only those, less any
 * that is also excluded. A value that is new to the data is not in the choice, so it shows.
 */
export function checkedOf(choice: FacetChoice | undefined, domain: readonly string[]): string[] {
  if (!choice) return [...domain]
  return domain.filter((v) => (choice.include.length === 0 || choice.include.includes(v)) && !choice.exclude.includes(v))
}

/**
 * The state in which exactly `checked` of `domain` show. The unchecked values become the field's exclude list and the include list
 * empties, so the choice reads the same way every time. All checked: no choice, the field has no chip.
 */
export function withChecked(state: DataViewState, id: string, domain: readonly string[], checked: readonly string[]): DataViewState {
  return withChoice(state, id, { include: [], exclude: domain.filter((v) => !checked.includes(v)) })
}

/** The field without any choice: all its values show. */
export const resetField = (state: DataViewState, id: string): DataViewState => withChoice(state, id, { include: [], exclude: [] })

/** Search text, every field choice and the host's `blocked` and `blocking` flags are gone. Sort, hidden columns, mode and `scope` stay. */
export const clearAll = (state: DataViewState): DataViewState => ({ ...state, search: "", facets: {}, blocked: false, blocking: false })

/** True when `clearAll` would change something that shows: search, a chip, or one of the two flags. */
export const hasFilter = <T>(state: DataViewState, columns: readonly Column<T>[]): boolean =>
  state.search !== "" || state.blocked || state.blocking || chipsOf(state, columns).length > 0

/** The columns that offer a filter: those with a `facet` that are not hidden (a hidden column offers no filter, as in the table). */
export const filterable = <T>(columns: readonly Column<T>[], hidden: readonly string[] = []): Column<T>[] => columns.filter((c) => c.facet && !hidden.includes(c.id))

/**
 * One chip per column that has a choice, in column order. A choice on a name that is no column has no chip. On a hidden column
 * only the excluded values show: they still act and the chip is the only way to remove them; an included value does not act there.
 */
export function chipsOf<T>(state: DataViewState, columns: readonly Column<T>[]): Chip[] {
  return filterable(columns).flatMap((c) => {
    const choice = own(state.facets, c.id)
    const include = state.hidden.includes(c.id) ? [] : (choice?.include ?? [])
    return choice && include.length + choice.exclude.length > 0 ? [{ field: c.id, title: c.title, include, exclude: choice.exclude }] : []
  })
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

/**
 * How many rows the state lets through: search, include and exclude values. The host's `blocked`, `blocking` and `scope` are not applied here.
 * With `searched` the host has already applied the search to `rows`, so the text in `state.search` is not applied again.
 */
export const shownCount = <T>(rows: readonly T[], state: DataViewState, columns: readonly Column<T>[], searched = false): number =>
  filterRows(withoutExcluded(rows, state.facets, columns), { ...toTableView(state), ...(searched && { search: "" }) }, columns).length

/** The columns a sort key may still pick: every column that no other key uses. `index` is the key being edited (or `state.sort.length` for a new one). */
export const freeSortColumns = <T>(state: DataViewState, columns: readonly Column<T>[], index: number): Column<T>[] =>
  columns.filter((c) => !state.sort.some((key, i) => i !== index && key.id === c.id))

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

/** A key of the state's content. A host may build a new state object on every render; a focus target waits for this key to change. */
export const stateKey = (state: DataViewState): string => JSON.stringify(state)
