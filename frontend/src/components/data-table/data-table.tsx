import {
  columnVisibilityFeature,
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type Row,
  type SortFn,
} from "@tanstack/react-table"
import { useVirtualizer } from "@tanstack/react-virtual"
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { ColumnMenu, HeadMark, headName } from "@/components/column-menu/column-menu"
import type { ColumnEntries, ColumnFilter } from "@/components/column-menu/column-menu-popup"
import type { MenuHeading } from "./data-table-menus"
import { useColumnHeads } from "@/components/column-menu/use-column-heads"
import { Announce } from "@/components/ui/announce"
import { placeMenuParts } from "@/lib/menu-at"
import { arrowKey } from "@/lib/single-keys"
import { cn } from "@/lib/utils"

import {
  cleared,
  compareValues,
  filterRows,
  moveIndex,
  type Column,
  type RowAction,
  type TableView,
} from "./data-table-model"
import { withHidden } from "./data-table-view-edits"
import { useMenuTrigger } from "./menu-trigger"

export { cleared, facets, filterRows, initialView } from "./data-table-model"
export type { Column, RowAction, TableView, Value } from "./data-table-model"

/** Every text of the table. The defaults are English; pass the texts of your language. */
export interface DataTableLabels {
  search: string
  /** The count line, for example "12 rows"; it is announced when it changes. */
  hits: (count: number) => string
  /** The button that opens the menu to show and hide columns. */
  columns: string
  /** The name of a column header button; `filtered` is true while the column has a filter. */
  columnMenu: (title: string, filtered: boolean, sort: { desc: boolean; rank: number | null } | null) => string
  /** Clears the search and the filters. */
  reset: string
  /** The name of the button that opens the actions of a row. */
  rowActions: string
  loading: string
  error: string
  /** Shown when rows exist and search and filters match none. */
  noResults: string
  /** The name of the header checkbox that checks or unchecks every row of the current result (default: "Select all rows"). Optional, so a full set of labels written before it stays valid. */
  checkAll?: string
}

const DEFAULT_LABELS: DataTableLabels = {
  search: "Search",
  hits: (count) => `${count} ${count === 1 ? "row" : "rows"}`,
  columns: "Columns",
  columnMenu: headName,
  reset: "Reset filters",
  rowActions: "Row actions",
  loading: "Loading",
  error: "The data could not be loaded.",
  noResults: "No row matches.",
}

export interface DataTableProps<T> {
  /** The accessible name of the table. */
  label: string
  rows: readonly T[]
  columns: readonly Column<T>[]
  rowKey: (row: T) => string
  /** The step of the surface ladder of a row that stands out, a group heading say (its cells do not cut their text: a heading runs on into the empty cells beside it); the other rows stay on the page tone. */
  rowSurface?: (row: T) => "shell" | "group" | undefined
  /** Controlled. The table changes it only through `onViewChange`; the host keeps it. */
  view: TableView
  onViewChange: (view: TableView) => void
  /** The key of the selected row (`aria-selected`). */
  selected?: string | null
  /** Click, Enter or Space on a row. */
  onSelect?: (row: T) => void
  /** Double-click or Shift+Enter on a row. */
  onOpen?: (row: T) => void
  rowActions?: (row: T) => RowAction<T>[]
  /** The head line of a row's menu: what it acts on. */
  menuHeading?: (row: T) => MenuHeading | undefined
  /**
   * Check several rows. The host owns the set: the keys (`rowKey`) of the checked rows. Setting `onCheckedChange` adds a first column of
   * checkboxes and a header checkbox for the current result; the table changes the set only by calling `onCheckedChange` with the next one.
   * A key stays checked while its row is filtered out or the list changes; the header, Mod+A and a Shift range act on the rows of the current
   * result, also those not rendered in a `virtual` table. Escape clears the whole set. Space on a focused row then toggles it (Shift+Space
   * checks the range from the last toggled row) and Enter still selects. `aria-selected` keeps marking only `selected`.
   */
  checked?: ReadonlySet<string>
  onCheckedChange?: (checked: ReadonlySet<string>) => void
  /** Which rows have a checkbox (default all rows but heading rows). lif: a heading row it accepts keeps its box cell. */
  checkable?: (row: T) => boolean
  /** lif: the "Filter" of a column head, from the host's fields; without it the head has none. */
  columnFilter?: (id: string) => ColumnFilter | undefined
  /** lif (beans-6j62): entries of its own in the menu of a column. */
  columnActions?: (id: string) => ColumnEntries["actions"]
  /** lif: "Move left" (-1) and "Move right" (1) of a column head: the host orders `columns`. Without it there is no move. */
  onMoveColumn?: (id: string, step: 1 | -1) => void
  /** The accessible name of a row's checkbox (default: the row key). */
  checkLabel?: (row: T) => string
  /** lif: the accessible name of a row that has to say more than its cells (a fold state), for the row that takes the focus. */
  rowLabel?: (row: T) => string | undefined
  /** A box that stands for several rows and has only some of them checked: it shows the mixed state (a group row). */
  checkMixed?: (row: T) => boolean
  /** `false`: a Shift range passes over the row's box, which is checked only by itself (a group row). Default: every box takes part. */
  checkInRange?: (row: T) => boolean
  /**
   * When the boxes show. `"always"` (default): every box. `"when-needed"`: a row's box shows on hover, on keyboard focus in the row and, once any
   * row is checked, on every row; the header box likewise on hover or keyboard focus in the table. Touch screens (no hover) show them always.
   * The column keeps its room, so nothing moves.
   */
  checkVisibility?: "always" | "when-needed"
  /** Show a row's actions button only while the row is hovered, has focus inside it or is the open one, or its menu is open; on a touch screen it always shows. */
  actionsOnHover?: boolean
  /** Extra controls at the end of the toolbar, before the columns menu. */
  toolbar?: ReactNode
  /**
   * Render the table's own toolbar row: search, row count, reset, `toolbar` and the Columns menu. Default `true`. A host with its own bar
   * (`DataViewToolbar`) sets `false` and places `DataTableColumnsMenu` in it; the "no results" block stays.
   */
  toolbarRow?: boolean
  /** `loading` and `error` replace the table; `ready` shows it. */
  state?: "loading" | "error" | "ready"
  /** The content when `rows` is empty, with the first step. It replaces the toolbar and the table. */
  empty: ReactNode
  /** While `rows` is empty the head row stays and `empty` follows the table: a filter set in a column head can be undone there. */
  keepHead?: boolean
  /** Told when the menu of a column head opens and when it closes: a host keeps the head while one is open (`keepHead`). */
  onHeadMenuChange?: (open: boolean) => void
  labels?: Partial<DataTableLabels>
  className?: string
  /**
   * Render only the rows in view (plus a few more) for a long list. The table scrolls inside `maxHeight` (a CSS length) and every row
   * is exactly `rowHeight` px high: a cell stays on one line and holds no content taller than `rowHeight` minus its 16 px of padding and 1 px border.
   * A `heading` row is `headingHeight` px high instead (default: `rowHeight`).
   * Without it all rows render and the parent scrolls.
   */
  virtual?: { rowHeight: number; headingHeight?: number; maxHeight: string }
  /**
   * The host has already searched and filtered `rows` (on a server, say). The table renders exactly these rows in the given order:
   * it has no search box and no filter in the header menus, and `view.search` and `view.filter` do nothing. It sorts only by `view.sort`,
   * so start with `sort: []` and the order changes when a person picks a sort in a header menu.
   */
  narrowed?: boolean
  /** The host has sorted `rows` by `view.sort`: the header menus show the sort, and the table keeps the given order. */
  presorted?: boolean
  /**
   * A heading row: for a row this returns content for, the table draws that content in one cell across the whole row, in place of the
   * cells and the actions. Use it for group headings among the rows. The row still takes focus and the keys like any row; `onSelect` and
   * `onOpen` also get the heading row, so ignore it there.
   */
  heading?: (row: T) => ReactNode | undefined
}

/** Rows rendered above and below the view; with a 600 px view of 37 px rows the table holds about 34 `tr`. */
const OVERSCAN = 8
const NONE: ReadonlySet<string> = new Set()

// Sorting and column visibility; the core row model is built in. Everything else is the model file.
const features = tableFeatures({ rowSortingFeature, columnVisibilityFeature, sortedRowModel: createSortedRowModel() })
type Features = typeof features
/** TanStack wants object rows; the table hands the caller its own `T` back. */
type Rec<T> = T & object

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
const BUTTON = cn("rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset", FOCUS)
/** The narrowest a column without a `width` may get in a virtual table, in px. Below it the table keeps its width and the scroll area scrolls sideways. */
const MIN_REST = 80
/** The row-actions column of a virtual table, in px: the 32 px button and 4 px of padding on each side. */
const ACTIONS_WIDTH = 40
/** The checkbox column, in px: the 16 px box and 12 px of padding on each side. */
const CHECK_WIDTH = 44
const fixedMinWidth = <T,>(columns: readonly Column<T>[], actions: boolean, check: boolean): number =>
  columns.reduce((sum, c) => sum + (c.width ?? MIN_REST), (actions ? ACTIONS_WIDTH : 0) + (check ? CHECK_WIDTH : 0))
const CHECKBOX = cn("size-4 accent-brand", FOCUS)
// `checkVisibility="when-needed"`: a box fades in on hover, on keyboard focus in its row (or in the table, for the header box) and, once any row is
// checked, on every row. A screen with no hover shows them. Not `hidden`: the box stays in the tab order and the accessibility tree, and the column keeps its room.
const QUIET_ROW = "opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 [@media(hover:none)]:opacity-100"
const QUIET_HEAD = "opacity-0 group-hover/table:opacity-100 group-has-[:focus-visible]/table:opacity-100 [@media(hover:none)]:opacity-100"

/** What a row needs of the checkboxes: its own state and the calls of the table. */
interface RowCheck {
  checked: boolean
  /** A heading row or a row that `checkable` refuses has no checkbox. */
  able: boolean
  label: string
  any: boolean
  mixed: boolean
  /** The box waits for a hover or a focus (`checkVisibility`). */
  quiet: boolean
  toggle: (range: boolean) => void
  all: () => void
  clear: () => void
}
const HEAD_FIXED = "overflow-hidden"
const HEAD = "sticky top-0 z-10 border-b border-border bg-canvas px-3 py-2 text-left text-xs font-semibold text-text-muted"

const Kebab = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-4 fill-current">
    <circle cx="8" cy="3" r="1.4" />
    <circle cx="8" cy="8" r="1.4" />
    <circle cx="8" cy="13" r="1.4" />
  </svg>
)

// lif: a row menu waits for the parts its entries open (`placeMenuParts`).
const loadTableMenus = () => Promise.all([import("./data-table-menus"), placeMenuParts()]).then(([menus]) => menus)

/** The head of one column: its name as the button of the column menu (sort, the host's filter, move, hide). */
function HeaderMenu<T>({
  column,
  sort,
  filter,
  actions,
  move,
  hide,
  labels,
  onView,
  view,
  onOpenChange,
}: {
  onOpenChange: ((open: boolean) => void) | undefined
  column: Column<T>
  sort: { rank: number | null; desc: boolean | null }
  filter: ColumnFilter | undefined
  actions: ColumnEntries["actions"]
  move: ColumnEntries["move"]
  hide: ColumnEntries["hide"]
  labels: DataTableLabels
  view: TableView
  onView: (view: TableView) => void
}) {
  const glyph = column.headGlyph !== undefined
  const filtered = !!filter && filter.state.facets[filter.id] !== undefined
  const sorted = sort.desc === null ? null : { desc: sort.desc, rank: sort.rank }
  return (
    <ColumnMenu
      name={labels.columnMenu(column.title, filtered, sorted)}
      data-column-head={column.id}
      title={glyph ? column.title : undefined}
      // A head that is only a glyph shows no ⌄; the arrow of a sort takes the place of the glyph.
      chevron={!glyph}
      filtered={!glyph && filtered}
      sorted={glyph ? null : sorted}
      entries={() => ({ actions, sort: { view, id: column.id, onView }, filter, move, hide })}
      onOpenChange={onOpenChange}
      className={cn("-mx-1.5 -my-0.5 h-auto min-h-5 max-w-[calc(100%+0.75rem)] justify-start px-1.5 py-0.5 text-left font-semibold pointer-coarse:-my-2 pointer-coarse:min-h-(--control-height) pointer-coarse:min-w-(--control-height)", glyph && "max-w-none gap-0.5")}
    >
      {glyph ? (
        <HeadMark glyph={column.headGlyph} filtered={filtered} sorted={sorted} />
      ) : (
        <span className="truncate">{column.title}</span>
      )}
    </ColumnMenu>
  )
}

/**
 * The Columns button and its menu: show and hide columns, the last visible column stays. The table renders it in its own toolbar row;
 * a host that turns that row off with `toolbarRow={false}` places it in its own bar. The menu changes only `view.hidden`.
 */
export function DataTableColumnsMenu<T>({
  columns,
  view,
  labels: custom,
  onView,
  elsewhere,
}: {
  columns: readonly Column<T>[]
  view: TableView
  labels?: Partial<DataTableLabels>
  onView: (view: TableView) => void
  /** Columns the host shows in another way (id: where), say in group headings: listed unchecked and disabled, with that hint. */
  elsewhere?: Readonly<Record<string, string>>
}) {
  const { mod, props, popup } = useMenuTrigger(loadTableMenus)
  const labels = { ...DEFAULT_LABELS, ...custom }
  return (
    <>
      {/* In a toolbar that is a container narrower than 42rem the word gives way to an icon; the name stays (title and screen reader). */}
      <button {...props} title={labels.columns} className={cn(BUTTON, "@max-2xl/toolbar:inline-flex @max-2xl/toolbar:min-h-9 @max-2xl/toolbar:items-center")}>
        <svg viewBox="0 0 16 16" aria-hidden className="hidden size-3.5 shrink-0 fill-none stroke-current stroke-2 @max-2xl/toolbar:block">
          <path d="M2.5 3.5h11v9h-11zM6.2 3.5v9M9.8 3.5v9" />
        </svg>
        <span className="@max-2xl/toolbar:sr-only">{labels.columns}</span>
      </button>
      {mod && <mod.ColumnsPopup popup={popup} columns={columns} view={view} onView={onView} elsewhere={elsewhere} />}
    </>
  )
}

/** The button that opens the actions of one row. */
function RowActionsMenu<T>({ id, labelledBy, label, tabIndex, actions, data, quiet, heading }: { id: string; labelledBy: string; label: string; tabIndex: number; actions: RowAction<T>[]; data: T; quiet: boolean; heading: MenuHeading | undefined }) {
  const { mod, props, popup } = useMenuTrigger(loadTableMenus)
  return (
    <>
      <button
        {...props}
        id={id}
        aria-label={label}
        aria-labelledby={labelledBy}
        data-row-menu=""
        tabIndex={tabIndex}
        className={cn(
          "grid size-8 cursor-pointer place-items-center rounded-sm text-text-muted hover:bg-inset hover:text-text data-popup-open:bg-inset",
          // Under a coarse pointer the hit area is 44 by 44 px: down into the 45 px row and into the cell's padding, moving nothing.
          "pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:top-0 pointer-coarse:after:-bottom-3 pointer-coarse:after:-left-2 pointer-coarse:after:-right-1",
          // Quiet: only on a hovered row, a row with focus inside, the open row, or while its menu is open. Where nothing hovers (touch) it stays.
          quiet && "[@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 group-aria-[current=true]/row:opacity-100 data-popup-open:opacity-100",
          FOCUS
        )}
      >
        <Kebab />
      </button>
      {mod && <mod.RowActionsPopup popup={popup} actions={actions} data={data} heading={heading} />}
    </>
  )
}

// Written out in full for Tailwind.
const SURFACE = { shell: "bg-shell hover:bg-group", group: "bg-group hover:bg-tile" } as const

function BodyRow<T>({
  row,
  index,
  columns,
  selected,
  tabIndex,
  actions,
  quietActions,
  menuHeading,
  heading,
  span,
  labels,
  height,
  autoScroll,
  check,
  surface,
  label,
  onFocus,
  onMove,
  onSelect,
  onOpen,
}: {
  row: Row<Features, Rec<T>>
  /** Position among all rows after filter and sort, from 0. */
  index: number
  columns: ReadonlyMap<string, Column<T>>
  selected: boolean
  tabIndex: 0 | -1
  actions: RowAction<T>[] | undefined
  /** The actions button shows only on a hovered row or one with focus inside. */
  quietActions: boolean
  menuHeading: DataTableProps<T>["menuHeading"]
  /** The content of a heading row (`heading`), and the number of columns it spans. */
  heading: ReactNode | undefined
  span: number
  labels: DataTableLabels
  /** The fixed row height of a virtual table; the cells then keep to one line. */
  height: number | undefined
  /** Scroll the page to the row when it becomes the selected one. A virtual table scrolls its own window instead. */
  autoScroll: boolean
  /** Set when the table has checkboxes. */
  check: RowCheck | undefined
  surface: "shell" | "group" | undefined
  label: string | undefined
  onFocus: () => void
  /** A row key press: true when it moved focus. */
  onMove: (key: string, index: number) => boolean
  onSelect?: (row: T) => void
  onOpen?: (row: T) => void
}) {
  const ref = useRef<HTMLTableRowElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const data = row.original
  // The name of the actions button is its own label and the first cell of the row, so each row's button has its own name.
  const ids = useId()
  useEffect(() => {
    if (selected && autoScroll) ref.current?.scrollIntoView?.({ block: "nearest" })
  }, [selected, autoScroll])
  const onKeyDown = (e: KeyboardEvent<HTMLTableRowElement>) => {
    const own = e.target === e.currentTarget
    // The keys of the row's own checkbox (it holds the row's tab stop) reach here too: Ctrl+A and Escape work from it; Space is the box's own.
    if (!own && e.target !== box.current) return
    if (check) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault()
        check.all()
        return
      }
      if (e.key === "Escape" && check.any) {
        e.preventDefault()
        check.clear()
        return
      }
      // Space checks, Enter selects. A heading row and a row without a box have nothing to check: Space selects them.
      if (own && e.key === " " && check.able) {
        e.preventDefault()
        check.toggle(e.shiftKey)
        return
      }
    }
    if (!own) return
    if (onMove(arrowKey(e), index)) {
      e.preventDefault()
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      ;(e.shiftKey && e.key === "Enter" ? onOpen : onSelect)?.(data)
    }
  }
  return (
    <tr
      ref={ref}
      tabIndex={tabIndex}
      aria-rowindex={index + 2}
      aria-label={label}
      aria-selected={check ? (check.able ? check.checked : undefined) : selected}
      aria-current={selected ? "true" : undefined}
      aria-keyshortcuts={onOpen ? "Shift+Enter" : undefined}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      style={height === undefined ? undefined : { height }}
      onClick={() => onSelect?.(data)}
      onDoubleClick={() => onOpen?.(data)}
      className={cn("group/row cursor-pointer outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-focus-ring", selected ? "bg-brand-soft" : check?.checked ? "bg-inset" : check && !surface ? "hover:bg-group" : "hover:bg-inset", surface && !check?.checked && SURFACE[surface])}
    >
      {check && (
        <td className="select-none border-b border-border p-0 align-top" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {check.able && (
            // The label is the cell: the whole cell takes the tap, not only the 16 px box; under a coarse pointer it is 44 by 44 px.
            <label className="block cursor-pointer px-3 py-2 pointer-coarse:p-3.5">
              <input
                ref={(el) => {
                  box.current = el
                  if (el) el.indeterminate = check.mixed
                }}
                type="checkbox"
                aria-label={check.label}
                tabIndex={tabIndex}
                checked={check.checked}
                // Shift is on the click that changes the box, also from the keyboard (Shift+Space on the box).
                onChange={(e) => check.toggle((e.nativeEvent as MouseEvent).shiftKey === true)}
                className={cn(CHECKBOX, "mt-0.5 block pointer-coarse:mt-0", check.quiet && QUIET_ROW)}
              />
            </label>
          )}
        </td>
      )}
      {heading !== undefined ? (
        // lif: the heading starts behind the box column of a row that has a box.
        <td colSpan={check ? span - 1 : span} className={cn("border-b border-border px-3 py-2 align-top", height !== undefined && "overflow-hidden text-ellipsis")}>
          {heading}
        </td>
      ) : (
        <>
        {row.getVisibleCells().map((cell, index) => {
          const column = columns.get(cell.column.id)!
          return (
            <td key={cell.id} id={index === 0 ? `${ids}-name` : undefined} className={cn("border-b border-border px-3 py-2 align-top", height !== undefined && !surface && "overflow-hidden text-ellipsis", (height !== undefined || column.scale === "time") && "whitespace-nowrap")}>
              {column.cell ? column.cell(data) : String(cell.getValue() ?? "")}
            </td>
          )
        })}
        {actions && (
          // Events of the menu bubble through its portal to the row: stop them here.
          <td className={cn("border-b border-border px-1 text-right align-top", height === undefined ? "py-1" : "py-0")} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            {actions.length > 0 && (
              <RowActionsMenu id={`${ids}-actions`} labelledBy={`${ids}-actions ${ids}-name`} label={labels.rowActions} tabIndex={tabIndex} actions={actions} data={data} quiet={quietActions} heading={menuHeading?.(data)} />
            )}
          </td>
        )}
        </>
      )}
    </tr>
  )
}

/**
 * A table with search, facet filters, multi-key sort and column visibility. The host owns the view (`view`, `onViewChange`);
 * the table never keeps it. The table filters and searches the rows, and TanStack Table sorts them and holds the visible columns.
 * Rows move by arrow keys (one tab stop): Enter or Space selects, Shift+Enter or a double-click opens.
 * Without `virtual` the table does not scroll itself: the parent scrolls and the header sticks to its top. With `virtual` it scrolls inside its own `maxHeight`.
 */
export function DataTable<T>({
  label,
  rows,
  columns,
  rowKey,
  rowSurface,
  view,
  onViewChange,
  selected,
  onSelect,
  onOpen,
  rowActions,
  menuHeading,
  actionsOnHover = false,
  toolbar,
  toolbarRow = true,
  state = "ready",
  empty,
  keepHead = false,
  onHeadMenuChange,
  labels: custom,
  className,
  virtual,
  narrowed,
  presorted = false,
  heading,
  checked,
  onCheckedChange,
  checkable,
  columnFilter,
  columnActions,
  onMoveColumn,
  checkLabel,
  rowLabel,
  checkMixed,
  checkInRange,
  checkVisibility = "always",
}: DataTableProps<T>) {
  const labels = useMemo<DataTableLabels>(() => ({ ...DEFAULT_LABELS, ...custom }), [custom])
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const byId = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])
  const visible = useMemo(() => columns.filter((c) => !view.hidden.includes(c.id)), [columns, view.hidden])
  const matched = useMemo(() => (narrowed ? rows : filterRows(rows, view, columns)), [narrowed, rows, view, columns])
  const defs = useMemo<ColumnDef<Features, Rec<T>>[]>(
    () =>
      columns.map((c) => {
        const compare = compareValues(c)
        const sortFn: SortFn<Features, Rec<T>> = (a, b, id) => compare(a.getValue<string | number>(id), b.getValue<string | number>(id))
        return { id: c.id, accessorFn: (row) => c.value(row) ?? undefined, sortUndefined: "last", sortFn }
      }),
    [columns],
  )
  const table = useTable({
    features,
    data: matched as Rec<T>[],
    columns: defs,
    getRowId: rowKey,
    // No pages: otherwise TanStack resets state while rendering each time `matched` is a new array.
    autoResetAll: false,
    manualSorting: presorted,
    state: {
      sorting: view.sort,
      columnVisibility: Object.fromEntries(view.hidden.map((id) => [id, false])),
    },
  })

  // Hooks stay above the early returns below.
  const sorted = table.getRowModel().rows
  const scrollRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLTableSectionElement>(null)
  const columnIds = visible.map((column) => column.id)
  const heads = useColumnHeads(
    headRef,
    columnIds,
    (id) => columns.find((column) => column.id === id)!.title,
    onMoveColumn,
    // A host with a filter of its own (`columnFilter`) shows it outside the column, so hiding the column keeps it.
    (id) => onViewChange(columnFilter ? { ...view, hidden: [...view.hidden, id] } : withHidden(view, id, true)),
  )
  // The sticky header sits above the first row inside the scroll area: the virtual list starts below it. Only a virtual table measures it.
  const [headHeight, setHeadHeight] = useState(0)
  useLayoutEffect(() => {
    const height = headRef.current?.offsetHeight ?? 0
    if (virtual && height !== headHeight) setHeadHeight(height)
  })
  // A heading row: `heading` returns content for it. `null` is no content, the same here and where the row is drawn.
  const headingOf = (data: T) => heading?.(data) ?? undefined
  const heightOf = (data: T) => (headingOf(data) !== undefined ? virtual?.headingHeight : undefined) ?? virtual?.rowHeight ?? 0
  const virtualizer = useVirtualizer({
    count: virtual ? sorted.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => heightOf(sorted[i]!.original),
    overscan: OVERSCAN,
    scrollMargin: headHeight,
    scrollPaddingStart: headHeight,
  })
  // The virtualizer keeps measured sizes until told: a new row height (a narrower window) needs a new measure, and so do rows that change
  // order while heading rows differ in height from the others (the headings in between change index, the sizes stay with the old index).
  // On a new row height the same rows stay in view: the first row below the header keeps its place, from the last offset the person
  // scrolled to (the browser's own scroll anchoring is off, see below).
  const top = useRef(0)
  const lastRowHeight = useRef(virtual?.rowHeight)
  useLayoutEffect(() => {
    const was = lastRowHeight.current
    lastRowHeight.current = virtual?.rowHeight
    const box = scrollRef.current
    let anchor: { index: number; part: number } | undefined
    if (box && was && virtual?.rowHeight && was !== virtual.rowHeight) {
      const at = top.current + headHeight // the first row below the sticky header
      const item = virtualizer.getVirtualItems().find((v) => v.end > at)
      if (item) anchor = { index: item.index, part: (at - item.start) / item.size }
    }
    virtualizer.measure()
    if (box && anchor) {
      const [start] = virtualizer.getOffsetForIndex(anchor.index, "start") ?? [0] // where the row sits below the header
      top.current = start + anchor.part * heightOf(sorted[anchor.index]!.original) // not waiting for the scroll event: a second change may come first
      box.scrollTop = top.current
    }
  }, [virtual?.rowHeight, virtual?.headingHeight, virtual?.headingHeight && sorted])
  // The key of the row that gets focus as soon as it is rendered: a row that is scrolled to is not in the page yet. A key, not an index:
  // a sort between the key press and the render cannot move the focus to another row.
  const wanted = useRef<string | null>(null)
  const focusWanted = () => {
    if (wanted.current === null) return
    const at = sorted.findIndex((r) => r.id === wanted.current)
    if (at < 0) {
      wanted.current = null
      return
    }
    const tr = scrollRef.current?.querySelector<HTMLElement>(`tr[aria-rowindex="${at + 2}"]`)
    if (!tr) return
    wanted.current = null
    tr.focus()
  }
  useEffect(focusWanted)
  // Checkboxes. The set is the host's; a range and "all" are worked out on the sorted rows, so rows outside the virtual window count.
  const checking = onCheckedChange !== undefined
  const checkedKeys = checked ?? NONE
  // lif: a heading row has a box when `checkable` says so.
  const ableRow = (row: Row<Features, Rec<T>>) => checkable?.(row.original) ?? headingOf(row.original) === undefined
  const checkAnchor = useRef<string | null>(null)
  const ableKeys = useMemo(() => (checking ? sorted.filter(ableRow).map((r) => r.id) : []), [checking, sorted, heading, checkable])
  const emit = (next: Set<string>) => onCheckedChange?.(next)
  const toggleCheck = (key: string, range: boolean) => {
    const next = new Set(checkedKeys)
    const inRange = (row: Row<Features, Rec<T>>) => ableRow(row) && (checkInRange?.(row.original) ?? true)
    const from = range && checkAnchor.current !== null ? sorted.findIndex((r) => r.id === checkAnchor.current) : -1
    const to = sorted.findIndex((r) => r.id === key)
    if (from >= 0 && to >= 0 && inRange(sorted[to]!)) {
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) if (inRange(sorted[i]!)) next.add(sorted[i]!.id)
    } else {
      if (!next.delete(key)) next.add(key)
      checkAnchor.current = key
    }
    emit(next)
  }
  const quiet = checkVisibility === "when-needed" && checkedKeys.size === 0
  const checkedHere = ableKeys.reduce((n, key) => n + (checkedKeys.has(key) ? 1 : 0), 0)
  const checkAllHere = () => emit(new Set([...checkedKeys, ...ableKeys]))
  const toggleAll = () => {
    const next = new Set(checkedKeys)
    if (ableKeys.length > 0 && checkedHere === ableKeys.length) {
      for (const key of ableKeys) next.delete(key)
      checkAnchor.current = null
    } else for (const key of ableKeys) next.add(key)
    emit(next)
  }
  const checkFor = (row: Row<Features, Rec<T>>): RowCheck | undefined =>
    checking
      ? {
          checked: checkedKeys.has(row.id),
          able: ableRow(row),
          label: checkLabel ? checkLabel(row.original) : row.id,
          mixed: checkMixed?.(row.original) ?? false,
          any: checkedKeys.size > 0,
          quiet,
          toggle: (range) => toggleCheck(row.id, range),
          all: checkAllHere,
          clear: () => {
            checkAnchor.current = null
            emit(new Set())
          },
        }
      : undefined
  const move = (key: string, index: number) => {
    const to = moveIndex(key, index, sorted.length)
    if (to === null) return false
    // Without `virtual` an arrow key on the first or last row has no neighbour and does nothing, so the page keeps its own scroll.
    if (!virtual && to === index && key.startsWith("Arrow")) return false
    wanted.current = sorted[to]!.id
    if (virtual) virtualizer.scrollToIndex(to)
    focusWanted()
    return true
  }
  // The key last scrolled to: a new selection scrolls, and so does a selected row that arrives later; a re-sort or a scroll by the person does not.
  const scrolledTo = useRef<string | null>(null)
  useEffect(() => {
    if (!virtual || selected == null) {
      scrolledTo.current = null
      return
    }
    if (scrolledTo.current === selected) return
    const at = sorted.findIndex((r) => r.id === selected)
    if (at < 0) {
      scrolledTo.current = null
      return
    }
    scrolledTo.current = selected
    virtualizer.scrollToIndex(at)
  }, [selected, sorted])
  const windowItems = virtual ? virtualizer.getVirtualItems() : null
  const padTop = windowItems?.length ? windowItems[0]!.start - headHeight : 0
  const padBottom = windowItems?.length ? virtualizer.getTotalSize() - (windowItems[windowItems.length - 1]!.end - headHeight) : 0
  const shown = windowItems ? windowItems.map((v) => ({ row: sorted[v.index]!, index: v.index })) : sorted.map((row, index) => ({ row, index }))
  const spanAll = visible.length + (rowActions ? 1 : 0) + (checking ? 1 : 0)

  if (state === "loading") {
    return (
      <div role="status" className={cn("grid gap-2", className)}>
        <span className="text-sm text-text-muted">{labels.loading}</span>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} aria-hidden className="h-8 animate-pulse rounded-md bg-inset" />
        ))}
      </div>
    )
  }
  if (state === "error") {
    return (
      <div role="alert" className={cn("rounded-md border border-border-strong bg-status-danger-soft px-4 py-3 text-sm text-text", className)}>
        {labels.error}
      </div>
    )
  }
  if (rows.length === 0 && !keepHead) return <div className={className}>{empty}</div>

  const stopKey = [focusKey, selected].find((k) => k != null && sorted.some((r) => r.id === k)) ?? sorted[0]?.id
  // A virtual table may hold its tab stop outside the window: the first row in view then takes it, so Tab still reaches the rows
  // and does not scroll back to an overscan row.
  const firstInView = virtualizer.range?.startIndex ?? 0
  const stop = shown.some((s) => s.row.id === stopKey) ? stopKey : (shown.find((s) => s.index >= firstInView) ?? shown[0])?.row.id
  const filtering = !narrowed && (view.search.trim() !== "" || visible.some((c) => c.facet && view.filter[c.id]?.length))
  const reset = () => onViewChange(cleared(view))
  const actionsFor = (row: T) => rowActions?.(row)
  return (
    <div className={cn("grid gap-3", className)}>
      <Announce>{heads.said}</Announce>
      {toolbarRow && (
      <div className="flex flex-wrap items-center gap-2">
        {!narrowed && (
          <input
            type="search"
            aria-label={labels.search}
            placeholder={labels.search}
            value={view.search}
            onChange={(e) => onViewChange({ ...view, search: e.target.value })}
            className={cn("w-56 rounded-md border border-border-strong bg-canvas px-3 py-1.5 text-sm text-text placeholder:text-text-muted", FOCUS)}
          />
        )}
        <span role="status" className="text-sm text-text-muted">
          {labels.hits(matched.length)}
        </span>
        {filtering && (
          <button type="button" onClick={reset} className={BUTTON}>
            {labels.reset}
          </button>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {toolbar}
          <DataTableColumnsMenu columns={columns} view={view} labels={labels} onView={onViewChange} />
        </div>
      </div>
      )}
      {matched.length === 0 && rows.length > 0 ? (
        <div className="grid justify-items-start gap-2 rounded-md border border-border px-4 py-6 text-sm text-text">
          {labels.noResults}
          <button type="button" onClick={reset} className={BUTTON}>
            {labels.reset}
          </button>
        </div>
      ) : (
        <div ref={scrollRef} className={virtual ? "overflow-auto [overflow-anchor:none]" : "contents"} style={virtual ? { maxHeight: virtual.maxHeight } : undefined} onScroll={virtual ? (e) => (top.current = e.currentTarget.scrollTop) : undefined}>
          <table role="grid" aria-multiselectable={checking || undefined} aria-label={label} aria-rowcount={sorted.length + 1} className={cn("group/table isolate w-full border-separate border-spacing-0 text-sm text-text", virtual && "table-fixed")} style={virtual ? { minWidth: fixedMinWidth(visible, !!rowActions, checking) } : undefined}>
            {virtual && (
              // A virtual table mounts only some rows. Auto layout would measure the columns from them and move the edges while you scroll.
              <colgroup>
                {checking && <col style={{ width: CHECK_WIDTH }} />}
                {visible.map((c) => (
                  <col key={c.id} style={c.width === undefined ? undefined : { width: c.width }} />
                ))}
                {rowActions && <col style={{ width: ACTIONS_WIDTH }} />}
              </colgroup>
            )}
            <thead ref={headRef}>
              <tr aria-rowindex={1}>
                {checking && (
                  <th scope="col" className={cn(HEAD, "w-11 pointer-coarse:p-0", virtual && HEAD_FIXED)}>
                    <label className="block cursor-pointer pointer-coarse:p-3.5">
                      <input
                        type="checkbox"
                        aria-label={labels.checkAll ?? "Select all rows"}
                        checked={ableKeys.length > 0 && checkedHere === ableKeys.length}
                        ref={(el) => {
                          // Mixed: some boxes of the result are checked, or a group box has a part of its rows (which are not rows here).
                          if (el)
                            el.indeterminate =
                              checkedHere < ableKeys.length &&
                              (checkedHere > 0 || (checkedKeys.size > 0 && sorted.some((r) => ableRow(r) && checkMixed?.(r.original))))
                        }}
                        disabled={ableKeys.length === 0}
                        onChange={toggleAll}
                        className={cn(CHECKBOX, "block", quiet && QUIET_HEAD)}
                      />
                    </label>
                  </th>
                )}
                {table.getVisibleLeafColumns().map((leaf) => {
                  const column = byId.get(leaf.id)!
                  const at = view.sort.findIndex((k) => k.id === column.id)
                  const desc = at < 0 ? null : view.sort[at]!.desc
                  const shownAt = columnIds.indexOf(column.id)
                  return (
                    <th key={column.id} scope="col" aria-sort={at === 0 ? (desc ? "descending" : "ascending") : undefined} className={cn(HEAD, virtual && HEAD_FIXED)}>
                      <HeaderMenu
                        column={column}
                        sort={{ desc, rank: at >= 0 && view.sort.length > 1 ? at + 1 : null }}
                        filter={columnFilter?.(column.id)}
                        actions={columnActions?.(column.id)}
                        move={onMoveColumn && { left: shownAt > 0 ? () => heads.move(column.id, -1) : undefined, right: shownAt < columnIds.length - 1 ? () => heads.move(column.id, 1) : undefined }}
                        hide={column.keep ? undefined : { run: () => heads.hide(column.id), off: columnIds.length < 2 ? "The last column stays." : undefined }}
                        labels={labels}
                        view={view}
                        onView={onViewChange}
                        onOpenChange={onHeadMenuChange}
                      />
                    </th>
                  )
                })}
                {rowActions && (
                  <th scope="col" className={cn(HEAD, virtual && HEAD_FIXED)}>
                    <span className="sr-only">{labels.rowActions}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {padTop > 0 && (
                <tr aria-hidden style={{ height: padTop }}>
                  <td colSpan={spanAll} />
                </tr>
              )}
              {shown.map(({ row, index }) => (
                <BodyRow
                  key={row.id}
                  row={row}
                  index={index}
                  columns={byId}
                  selected={row.id === selected}
                  tabIndex={row.id === stop ? 0 : -1}
                  actions={actionsFor(row.original)}
                  quietActions={actionsOnHover}
                  menuHeading={menuHeading}
                  heading={headingOf(row.original)}
                  span={spanAll}
                  labels={labels}
                  height={virtual && heightOf(row.original)}
                  autoScroll={!virtual}
                  check={checkFor(row)}
                  surface={rowSurface?.(row.original)}
                  label={rowLabel?.(row.original)}
                  onFocus={() => {
                    wanted.current = null
                    setFocusKey(row.id)
                  }}
                  onMove={move}
                  onSelect={onSelect}
                  onOpen={onOpen}
                />
              ))}
              {padBottom > 0 && (
                <tr aria-hidden style={{ height: padBottom }}>
                  <td colSpan={spanAll} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {rows.length === 0 && empty}
    </div>
  )
}
