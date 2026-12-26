import type { Column, TableView } from "@/components/data-table/data-table"
import type { SearchPlace } from "@/lib/search-places"

/** At most this many sort keys, as in the table. */
export const MAX_SORT = 3

/** At most this many include values, and as many exclude values, per field when a state is read from a URL: a crafted link cannot make the view slow. */
export const MAX_FACET_VALUES = 1000

/** How the rows are drawn. Only `table` is drawn so far; `list` and `tree` are held and carried in the URL until their modes exist. */
export const MODES = ["table", "list", "tree"] as const
export type Mode = (typeof MODES)[number]

/** The choice on one field: a row needs one of the `include` values (none: any) and none of the `exclude` values. `""` is "no value". */
export interface FacetChoice {
  include: string[]
  exclude: string[]
}

/** Everything a person sets on a view. The host owns it (or lets `DataView` keep it) and can keep it in a URL, see `data-view-url`. */
export interface DataViewState {
  mode: Mode
  search: string
  /** lif (beans-6j62): where `search` looks, as `searchChoice` writes it; empty: the usual places. */
  searchIn: SearchPlace[]
  /** Field (column) id to its choice. A field without an entry does not filter. An entry holds at least one value. */
  facets: Record<string, FacetChoice>
  /** Only rows that are ready to work on. The host applies it to `rows`; `DataView` only holds it. */
  ready: boolean
  /** The first key is the main one; at most `MAX_SORT` keys, each column once. */
  sort: { id: string; desc: boolean }[]
  /** Ids of the hidden columns. */
  hidden: string[]
  /** The id of the row the view is limited to (a project, say), or `null`. The host applies it to `rows`; `DataView` only holds it. */
  scope: string | null
}

export const EMPTY_STATE: DataViewState = {
  mode: "table",
  search: "",
  searchIn: [],
  facets: {},
  ready: false,
  sort: [],
  hidden: [],
  scope: null,
}

/** The start state of a table: nothing set, the columns with `hidden: true` hidden. */
export const initialState = <T>(columns: readonly Column<T>[]): DataViewState => ({
  ...EMPTY_STATE,
  hidden: columns.filter((c) => c.hidden).map((c) => c.id),
})

/** The table's view of a state: search, the include values, sort and hidden columns. */
export function toTableView(state: DataViewState): TableView {
  return {
    search: state.search,
    filter: Object.fromEntries(Object.entries(state.facets).filter(([, f]) => f.include.length > 0).map(([id, f]) => [id, f.include])),
    sort: state.sort,
    hidden: state.hidden,
  }
}

/** The state after the table changed its view: the view replaces search, include values, sort and hidden columns; the exclude values stay. */
export function withTableView(state: DataViewState, view: TableView): DataViewState {
  // Own keys only, and fromEntries (not `facets[id] = ...`): a field called `__proto__` or `constructor` stays a field.
  const own = <V>(record: Record<string, V>, id: string) => (Object.hasOwn(record, id) ? record[id] : undefined)
  const facets = Object.fromEntries(
    [...new Set([...Object.keys(state.facets), ...Object.keys(view.filter)])]
      .map((id): [string, FacetChoice] => [id, { include: own(view.filter, id) ?? [], exclude: own(state.facets, id)?.exclude ?? [] }])
      .filter(([, choice]) => choice.include.length > 0 || choice.exclude.length > 0),
  )
  return { ...state, search: view.search, facets, sort: view.sort, hidden: view.hidden }
}

/** The state without what names no column, so a URL from an old version or a typo cannot reach the table. */
export function fitState<T>(state: DataViewState, columns: readonly Column<T>[]): DataViewState {
  const ids = new Set(columns.map((c) => c.id))
  return {
    ...state,
    facets: Object.fromEntries(Object.entries(state.facets).filter(([id]) => ids.has(id))),
    sort: state.sort.filter((key) => ids.has(key.id)).slice(0, MAX_SORT),
    hidden: state.hidden.filter((id) => ids.has(id)),
  }
}

/** The rows that have none of the exclude values of any field. A row without a value in a field has the value `""`. */
export function withoutExcluded<T>(rows: readonly T[], facets: DataViewState["facets"], columns: readonly Column<T>[]): readonly T[] {
  const excluding = columns.filter((c) => c.facet && facets[c.id]?.exclude.length)
  if (excluding.length === 0) return rows
  return rows.filter((row) =>
    excluding.every((c) => {
      const values = c.facet!(row)
      return (values.length ? values : [""]).every((v) => !facets[c.id]!.exclude.includes(v))
    }),
  )
}
