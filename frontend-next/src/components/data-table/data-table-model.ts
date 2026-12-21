import type { ReactNode } from "react"

import type { Glyph } from "@/lib/glyphs"

/** A cell value. `null` is empty: it sorts last in both directions and counts as "no value" in a facet. */
export type Value = string | number | null

export interface Column<T> {
  id: string
  title: string
  /** Value for sort, search and export. */
  value: (row: T) => Value
  /** Values of the facet; without it the column is no filter. A multi-valued trait counts under each value. An empty value is `""`. */
  facet?: (row: T) => readonly string[]
  /** `time` keeps a cell on one line. The scale does not change the sort: dates sort as text, so use ISO dates. */
  scale?: "nominal" | "ordinal" | "time"
  /** Fixed order and complete domain of the values (sort and facet). Values without a hit count 0. */
  order?: readonly string[]
  /** Width in px in a `virtual` table, which lays out its columns fixed. Columns without it share the rest equally, so give every column a width but the one that should take the rest (the title). Ignored in a table that is not `virtual`. */
  width?: number
  /** Hidden in the initial view; see `initialView`. */
  hidden?: boolean
  /** The cell content; without it the value is the text. */
  cell?: (row: T) => ReactNode
  /** The glyph of the column's row in a filter menu. */
  glyph?: Glyph
  /** A Yes/No flag (Blocked): a filter field only. Its chip names the shown values instead of counting them, and the sort menu leaves it out. */
  flag?: boolean
}

/** What the table shows. The host owns it; the table reports each change. */
export interface TableView {
  search: string
  /** Column id to the chosen facet values: OR within a column, AND across columns. A column without an entry does not filter. */
  filter: Record<string, string[]>
  /** The first key is the main one. */
  sort: { id: string; desc: boolean }[]
  hidden: string[]
}

export interface RowAction<T> {
  id: string
  label: string
  run: (row: T) => void
  disabled?: (row: T) => boolean
}

/** One filter column with the counts its menu shows. */
export interface Facet {
  id: string
  title: string
  /** The rows that match the other filters. */
  all: number
  /** Each value with the rows that match when this column holds only that value and the other filters apply. */
  options: [value: string, count: number][]
}

/** At most this many columns sort together. */
export const MAX_SORT = 3

export const initialView = <T>(columns: readonly Column<T>[]): TableView => ({
  search: "",
  filter: {},
  sort: [],
  hidden: columns.filter((c) => c.hidden).map((c) => c.id),
})

const NO_VALUE = ""
const byValue = (a: string, b: string) =>
  a === b ? 0 : a === NO_VALUE ? 1 : b === NO_VALUE ? -1 : a.localeCompare(b, undefined, { numeric: true })

const valuesOf = <T>(row: T, column: Column<T>): readonly string[] => {
  const values = column.facet?.(row) ?? []
  return values.length ? values : [NO_VALUE]
}

/** Lower case without accents. */
export const fold = (text: string): string => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** Does one of the values contain the term, ignoring case and accents? An empty value counts for nothing; an empty term matches everything. */
export const matchesSearch = (values: readonly Value[], term: string): boolean => {
  const needle = fold(term.trim())
  return needle === "" || values.some((v) => v !== null && fold(String(v)).includes(needle))
}

/** Does the filter hold for the row? Each facet column with a chosen value needs one of its values chosen. */
export function passes<T>(row: T, filter: TableView["filter"], columns: readonly Column<T>[]): boolean {
  return columns.every((c) => {
    const chosen = filter[c.id]
    return !c.facet || !chosen?.length || valuesOf(row, c).some((v) => chosen.includes(v))
  })
}

/** The rows that match the search and the filters of the visible columns; the search reads every column, hidden ones too. */
export function filterRows<T>(rows: readonly T[], view: TableView, columns: readonly Column<T>[]): T[] {
  const visible = columns.filter((c) => !view.hidden.includes(c.id))
  return rows.filter(
    (row) =>
      passes(row, view.filter, visible) &&
      matchesSearch(
        columns.map((c) => c.value(row)),
        view.search,
      ),
  )
}

/** Facets of the given columns with live counts. Pass the visible columns only: a hidden column offers no filter. */
export function facets<T>(rows: readonly T[], filter: TableView["filter"], columns: readonly Column<T>[]): Facet[] {
  return columns
    .filter((c) => c.facet)
    .map((c) => {
      const { [c.id]: _own, ...others } = filter
      // Filter once per column and count the values of the hits, not once per value.
      const hits = rows.filter((row) => passes(row, others, columns))
      const counts = new Map<string, number>()
      for (const row of hits) for (const v of new Set(valuesOf(row, c))) counts.set(v, (counts.get(v) ?? 0) + 1)
      const present = [...new Set(rows.flatMap((row) => valuesOf(row, c)))]
      // A fixed `order` is the domain; rows without a value still get their "no value" entry.
      const domain = c.order ? (present.includes(NO_VALUE) && !c.order.includes(NO_VALUE) ? [...c.order, NO_VALUE] : c.order) : present.sort(byValue)
      return { id: c.id, title: c.title, all: hits.length, options: domain.map((v) => [v, counts.get(v) ?? 0] as [string, number]) }
    })
}

/** Compare two values of a column: numbers by size, values of `order` by place and before all others, else text with numbers as numbers. */
export function compareValues<T>(column: Column<T>): (x: string | number, y: string | number) => number {
  const place = (v: string | number) => column.order?.indexOf(String(v)) ?? -1
  return (x, y) => {
    if (typeof x === "number" && typeof y === "number") return x - y
    const px = place(x)
    const py = place(y)
    // A value outside a partial `order` follows every value inside it; this keeps the comparison transitive.
    if (px >= 0 || py >= 0) return px < 0 ? 1 : py < 0 ? -1 : px - py
    return String(x).localeCompare(String(y), undefined, { numeric: true })
  }
}

/** The view with one facet set; no values remove the column from the filter. */
export function withFacet(view: TableView, id: string, values: readonly string[]): TableView {
  const { [id]: _old, ...others } = view.filter
  return { ...view, filter: values.length ? { ...others, [id]: [...values] } : others }
}

/** The view without search and filter; sort and hidden columns stay. */
export const cleared = (view: TableView): TableView => ({ ...view, search: "", filter: {} })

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

/** The index a row key moves to, or `null` when the key is not a row move. Arrow keys stop at the first and the last row. */
export function moveIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null
  if (key === "ArrowDown") return Math.min(current + 1, count - 1)
  if (key === "ArrowUp") return Math.max(current - 1, 0)
  if (key === "Home") return 0
  if (key === "End") return count - 1
  return null
}
