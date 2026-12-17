import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode } from "react"

import type { Column } from "@/components/data-table/data-table"
import type { DataViewState } from "@/components/data-view/data-view"
import { cn } from "@/lib/utils"
import { chipsOf, clearAll, hasFilter, removeValue, shownCount, stateKey } from "./data-view-toolbar-model"
import { usePopupTrigger } from "./lazy-popup"

/** Every text the toolbar shows. Pass the ones you change (`labels`). */
export interface DataViewToolbarLabels {
  group: string
  search: string
  filter: string
  sort: string
  clearAll: string
  /** The name of the button that closes a popover. */
  close: string
  /** The name of the Filter trigger when `n` fields have a choice. */
  filterSet: (n: number) => string
  /** The name of the Sort trigger when `n` sort keys are set. */
  sortSet: (n: number) => string
  /** With `defaultOrder`: the visible name of the Sort trigger, `order` being "Default" or the title of the first sort key. */
  sortOrder: (order: string) => string
  /** With `defaultOrder`: the name of the Sort trigger when `n` sort keys are set, `order` being the title of the first. */
  sortOrderSet: (order: string, n: number) => string
  /** With `defaultOrder`: how the view reads when no sort key is set. */
  sortDefault: string
  /** With `defaultOrder`: the muted line in the Sort popover. */
  sortNote: (order: string) => string
  fields: string
  searchFields: string
  searchValues: string
  noFields: string
  noValues: string
  /** The name of the value `""`. */
  noValue: string
  only: string
  not: string
  onlyValue: (value: string) => string
  notValue: (value: string) => string
  /** What a screen reader hears after a value: how many rows carry it. */
  hits: (n: number) => string
  removeValue: (value: string) => string
  /** The word before an excluded value in a chip. */
  excluded: string
  back: string
  sortKey: (n: number) => string
  sortField: (n: number) => string
  ascending: string
  descending: string
  direction: (n: number, desc: boolean) => string
  moveUp: (n: number) => string
  moveDown: (n: number) => string
  removeKey: (n: number) => string
  addKey: string
  result: (shown: number, total: number) => string
}

export const DEFAULT_LABELS: DataViewToolbarLabels = {
  group: "Filter and sort",
  search: "Search",
  filter: "Filter",
  sort: "Sort",
  clearAll: "Clear all",
  close: "Close",
  filterSet: (n) => `Filter, ${n} set`,
  sortSet: (n) => `Sort, ${n} ${n === 1 ? "key" : "keys"}`,
  sortOrder: (order) => `Sort: ${order}`,
  sortOrderSet: (order, n) => `Sort: ${order}, ${n} ${n === 1 ? "key" : "keys"}`,
  sortDefault: "Default",
  sortNote: (order) => `Default order: ${order}`,
  fields: "Fields",
  searchFields: "Search fields",
  searchValues: "Search values",
  noFields: "No field matches.",
  noValues: "No value matches.",
  noValue: "(no value)",
  only: "Only",
  not: "Not",
  onlyValue: (v) => `Only ${v}`,
  notValue: (v) => `Not ${v}`,
  hits: (n) => `${n} ${n === 1 ? "hit" : "hits"}`,
  removeValue: (v) => `Remove ${v}`,
  excluded: "not",
  back: "Back to fields",
  sortKey: (n) => `Sort key ${n}`,
  sortField: (n) => `Field of sort key ${n}`,
  ascending: "Ascending",
  descending: "Descending",
  direction: (n, desc) => `Direction of sort key ${n}: ${desc ? "descending" : "ascending"}`,
  moveUp: (n) => `Move sort key ${n} up`,
  moveDown: (n) => `Move sort key ${n} down`,
  removeKey: (n) => `Remove sort key ${n}`,
  addKey: "Add sort key",
  result: (shown, total) => `${shown} of ${total}`,
}

export interface DataViewToolbarProps<T> {
  /** The view's state; the toolbar reads search, include and exclude values and sort keys. */
  state: DataViewState
  /** Gets the whole next state. */
  onChange: (state: DataViewState) => void
  /** The columns of the view. Those with a `facet` offer a filter; all can sort. */
  columns: readonly Column<T>[]
  /** The rows of the view, before search and filters: they give the counts and the total. */
  rows: readonly T[]
  /** The number of rows that pass, when the host counts (a server does, or `blocked` and `scope` narrow the rows). Default: search, include and exclude values applied to `rows`. */
  shown?: number
  /**
   * The host has already applied the search text to `rows` (a server did, with its own syntax), so the toolbar does not apply it again to count:
   * the value counts and "N of M" read the rows as given. The box still shows and edits `state.search`. Such a host also passes `total` (the rows before the search), because `rows.length` is then only the rows found. Default: the search is applied to `rows`.
   */
  searched?: boolean
  /** The number of rows in all. Default: `rows.length`. */
  total?: number
  /**
   * How the view is ordered when no sort key is set, as a phrase ("status, then priority, type and title"). With it the Sort button names the order ("Sort: Default", then "Sort: <title of the first key>")
   * and the Sort popover says the default in a muted line above the add button. Default: the button says "Sort" and the popover has no line.
   */
  defaultOrder?: string
  labels?: Partial<DataViewToolbarLabels>
  /** Content before the group, on its row. */
  before?: ReactNode
  /** Content at the end of the group, inside its border: switches (`DataViewToolbarToggle`), a column menu. */
  menu?: ReactNode
  /** Content right after the group, outside its border: a scope chip, say. */
  extra?: ReactNode
  /** Content after that, at the end of the row. */
  after?: ReactNode
  /** The look of one value in a chip and in the value list, for a mark (a status dot, say). Default: the text. */
  renderValue?: (field: string, value: string) => ReactNode
  className?: string
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
/** A cell of the button group. */
const CELL = cn("inline-flex min-h-9 items-center gap-1.5 px-3 text-sm text-text hover:bg-inset data-popup-open:bg-inset", FOCUS)
/** Narrower than 28rem the cells give up some padding so the group, with two host switches, fits a phone. */
const CELL_TIGHT = "@max-md/toolbar:px-2"
const BADGE = "rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-text"

/** A switch for the `menu` slot: a cell of the group that stays pressed (`aria-pressed`), neutral tint and bold text when on. */
export function DataViewToolbarToggle({ pressed, className, ...props }: { pressed: boolean } & Omit<ComponentProps<"button">, "aria-pressed">) {
  return <button type="button" aria-pressed={pressed} className={cn(CELL, CELL_TIGHT, pressed && "bg-inset font-semibold", className)} {...props} />
}

const loadPopovers = () => import("./data-view-toolbar-popovers")

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-none stroke-current stroke-2">
    {children}
  </svg>
)

export function DataViewToolbar<T>({
  state,
  onChange,
  columns,
  rows,
  shown,
  searched,
  total,
  defaultOrder,
  labels: given,
  before,
  menu,
  extra,
  after,
  renderValue,
  className,
}: DataViewToolbarProps<T>) {
  const labels = useMemo(() => ({ ...DEFAULT_LABELS, ...given }), [given])
  const root = useRef<HTMLDivElement>(null)
  const filterPopup = usePopupTrigger(loadPopovers)
  const sortPopup = usePopupTrigger(loadPopovers)
  const chips = chipsOf(state, columns)
  const firstKey = state.sort.length > 0 ? (columns.find((c) => c.id === state.sort[0].id)?.title ?? state.sort[0].id) : labels.sortDefault
  const sortName = defaultOrder === undefined ? labels.sort : labels.sortOrder(firstKey)
  const counted = useMemo(() => shown ?? shownCount(rows, state, columns, searched), [shown, rows, state, columns, searched])
  const text = (field: string, value: string): ReactNode => renderValue?.(field, value) ?? (value === "" ? labels.noValue : value)
  const FilterPopover = filterPopup.mod?.FilterPopover
  const SortPopover = sortPopup.mod?.SortPopover

  // A removed chip value or Clear all takes its button along: the focus goes to the next remove button (the one now at its place),
  // else to the Filter trigger. -1 is Clear all. The host may apply the change later: the focus moves when the content of the state has changed, not when its object is new.
  const focusRemove = useRef<number | null>(null)
  const key = stateKey(state)
  useEffect(() => {
    if (focusRemove.current === null) return
    const buttons = root.current?.querySelectorAll<HTMLButtonElement>("[data-slot=chip] button")
    ;(buttons?.[focusRemove.current] ?? filterPopup.props.ref.current)?.focus()
    focusRemove.current = null
  }, [key, filterPopup.props.ref])
  const remove = (button: HTMLButtonElement, field: string, value: string) => {
    focusRemove.current = [...(root.current?.querySelectorAll("[data-slot=chip] button") ?? [])].indexOf(button)
    onChange(removeValue(state, field, value))
  }

  return (
    <div ref={root} className={cn("@container/toolbar flex w-full flex-col gap-2", className)} data-slot="data-view-toolbar">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {before}
        <div role="group" aria-label={labels.group} className="inline-flex items-stretch divide-x divide-border overflow-hidden rounded-md border border-border-strong bg-canvas">
          <input
            type="search"
            aria-label={labels.search}
            placeholder={labels.search}
            value={state.search}
            onChange={(e) => onChange({ ...state, search: e.target.value })}
            className="min-h-9 w-48 min-w-0 bg-transparent @max-2xl/toolbar:w-36 @max-md/toolbar:w-32 px-3 text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
          />
          <button {...filterPopup.props} aria-label={chips.length > 0 ? labels.filterSet(chips.length) : undefined} title={labels.filter} className={CELL}>
            <Icon>
              <path d="M2 3h12L9.5 8.5V13l-3 1V8.5z" />
            </Icon>
            <span className="@max-2xl/toolbar:sr-only">{labels.filter}</span>
            {chips.length > 0 && " "}
            {chips.length > 0 && (
              <span aria-hidden className={BADGE} data-slot="filter-count">
                {chips.length}
              </span>
            )}
          </button>
          <button {...sortPopup.props} aria-label={state.sort.length > 0 ? (defaultOrder === undefined ? labels.sortSet(state.sort.length) : labels.sortOrderSet(firstKey, state.sort.length)) : undefined} title={sortName} className={CELL}>
            <Icon>
              <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5" />
            </Icon>
            <span className="@max-2xl/toolbar:sr-only">{sortName}</span>
            {state.sort.length > 0 && " "}
            {state.sort.length > 0 && (
              <span aria-hidden className={BADGE} data-slot="sort-count">
                {state.sort.length}
              </span>
            )}
          </button>
          {menu}
        </div>
        {extra}
        <div className="ml-auto flex items-center gap-2 text-sm">
          {/* Always laid out: when nothing is set it is only hidden (not tabbable, not announced), so the bar does not change height on the first keystroke. */}
          <button
            type="button"
            onClick={() => {
              focusRemove.current = -1
              onChange(clearAll(state))
            }}
            title={labels.clearAll}
            className={cn("inline-flex min-h-9 items-center justify-center gap-1 rounded-md px-2 whitespace-nowrap text-text-muted hover:text-text @max-2xl/toolbar:min-w-9 @2xl/toolbar:underline", FOCUS, !hasFilter(state, columns) && "invisible")}
          >
            {/* Under 42rem the bar has no room for the word: a cross stands for it and the name stays for screen readers. */}
            <span className="@2xl/toolbar:hidden">
              <Icon>
                <path d="m4 4 8 8M12 4l-8 8" />
              </Icon>
            </span>
            <span className="@max-2xl/toolbar:sr-only">{labels.clearAll}</span>
          </button>
          <span role="status" data-slot="result" className="whitespace-nowrap text-text-muted">
            {labels.result(counted, total ?? rows.length)}
          </span>
          {after}
        </div>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {chips.map((chip) => (
            <span key={chip.field} data-slot="chip" className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-group px-2 py-1">
              <span className="font-semibold text-text-muted">{chip.title}:</span>
              {[...chip.include.map((v) => [v, false] as const), ...chip.exclude.map((v) => [v, true] as const)].map(([value, excluded]) => (
                <span key={`${excluded ? "x" : "i"}:${value}`} data-excluded={excluded || undefined} className="inline-flex items-center gap-0.5 rounded bg-inset pl-1.5">
                  {excluded && <span className="text-status-danger">{labels.excluded}</span>}
                  <span className={excluded ? "text-status-danger" : undefined}>{text(chip.field, value)}</span>
                  <button
                    type="button"
                    aria-label={labels.removeValue(value === "" ? labels.noValue : value)}
                    onClick={(e) => remove(e.currentTarget, chip.field, value)}
                    className={cn("grid size-6 place-items-center rounded text-text-muted hover:text-text", FOCUS)}
                  >
                    <Icon>
                      <path d="m4 4 8 8M12 4l-8 8" />
                    </Icon>
                  </button>
                </span>
              ))}
            </span>
          ))}
        </div>
      )}
      {FilterPopover && (
        <FilterPopover {...filterPopup.popup} rows={rows} searched={searched} state={state} columns={columns} onChange={onChange} labels={labels} counted={counted} total={total ?? rows.length} renderValue={text} />
      )}
      {SortPopover && <SortPopover {...sortPopup.popup} state={state} columns={columns} onChange={onChange} labels={labels} counted={counted} total={total ?? rows.length} defaultOrder={defaultOrder} />}
    </div>
  )
}
