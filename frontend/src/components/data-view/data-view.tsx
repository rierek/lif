import { useMemo, useState } from "react"

import { DataTable, type DataTableProps, type TableView } from "@/components/data-table/data-table"
import { fitState, initialState, MAX_SORT, toTableView, withoutExcluded, withTableView, type DataViewState } from "./data-view-model"

export { EMPTY_STATE, initialState, MAX_SORT, MODES, toTableView, withoutExcluded } from "./data-view-model"
export type { DataViewState, FacetChoice, Mode } from "./data-view-model"
export { decode, encode } from "./data-view-url"
export type { UrlBase } from "./data-view-url"

export interface DataViewProps<T> extends Omit<DataTableProps<T>, "view" | "onViewChange"> {
  /** Controlled: the host keeps the state and passes every change back. Without it the view keeps its own state. (`state` is the table's loading state.) */
  viewState?: DataViewState
  onViewStateChange?: (state: DataViewState) => void
  /** The start state when the view keeps its own state. Default: `initialState(columns)`. */
  defaultViewState?: DataViewState
}

/**
 * One view of rows: the state a person sets (search, include and exclude values per field, flags, sort, hidden columns, scope, mode) and
 * the table that shows it. Only table mode is drawn so far, whatever `mode` says.
 */
export function DataView<T>({ viewState, onViewStateChange, defaultViewState, rows, columns, narrowed, presorted, ...table }: DataViewProps<T>) {
  const [own, setOwn] = useState(() => defaultViewState ?? initialState(columns))
  // A host that sorts itself may sort by a key that is no column (Updated): the table keeps it, so a header adds to it.
  const current = useMemo(() => {
    const state = viewState ?? own
    const fitted = fitState(state, columns)
    return presorted ? { ...fitted, sort: state.sort.slice(0, MAX_SORT) } : fitted
  }, [viewState, own, columns, presorted])
  // Rows the host narrowed are shown as given; otherwise the exclude values of the state apply here.
  const shown = useMemo(() => (narrowed ? rows : withoutExcluded(rows, current.facets, columns)), [narrowed, rows, current.facets, columns])
  const view = useMemo(() => toTableView(current), [current])

  function change(next: TableView) {
    const updated = withTableView(current, next)
    if (viewState === undefined) setOwn(updated)
    onViewStateChange?.(updated)
  }

  return <DataTable<T> {...table} rows={shown} columns={columns} narrowed={narrowed} presorted={presorted} view={view} onViewChange={change} />
}
