import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import type { Column } from "@/components/data-table/data-table"
import type { DataViewState } from "@/components/data-view/data-view"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { checkedOf, chipsOf, clearAll, domainOf, hasFilter, resetField, shownCount, stateKey } from "./data-view-toolbar-model"
import { usePopupTrigger } from "./lazy-popup"

/** Every text the toolbar shows. Pass the ones you change (`labels`). */
export interface DataViewToolbarLabels {
  group: string
  search: string
  /** lif (beans-6j62): what the empty search field says where its name (`search`) is not enough. */
  searchPlaceholder?: string
  filter: string
  sort: string
  /** The name of the search button while the field is open. */
  closeSearch: string
  clearAll: string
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
  /** The name of the Scope field (see `scopes`). */
  scope: string
  searchFields: string
  searchValues: string
  noFields: string
  noValues: string
  /** The name of the value `""`. */
  noValue: string
  /** The box above a field's values: it checks or unchecks all of them. */
  all: string
  /** What a screen reader hears after a value: how many rows carry it. */
  hits: (n: number) => string
  /** The value of a field's chip: how many of the field's values show. */
  chipValue: (shown: number, of: number) => string
  /** The remove button of a field's chip: all values of the field show again. */
  removeField: (title: string) => string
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

/** The texts the bar itself shows. The popups have the rest (`POPOVER_LABELS`), so they load with the popups. */
export type BarLabelKey = "group" | "search" | "filter" | "sort" | "closeSearch" | "clearAll" | "filterSet" | "sortSet" | "sortOrder" | "sortOrderSet" | "sortDefault" | "noValue" | "chipValue" | "removeField" | "result"
/** The labels the bar passes on: its own texts and what the host changed. */
export type BarLabels = Pick<DataViewToolbarLabels, BarLabelKey> & Partial<DataViewToolbarLabels>

export const DEFAULT_LABELS: Pick<DataViewToolbarLabels, BarLabelKey> = {
  group: "Filter and sort",
  search: "Search",
  filter: "Filter",
  sort: "Sort",
  closeSearch: "Close search",
  clearAll: "Clear all",
  filterSet: (n) => `Filter, ${n} set`,
  sortSet: (n) => `Sort, ${n} ${n === 1 ? "key" : "keys"}`,
  sortOrder: (order) => `Sort: ${order}`,
  sortOrderSet: (order, n) => `Sort: ${order}, ${n} ${n === 1 ? "key" : "keys"}`,
  sortDefault: "Default",
  noValue: "(no value)",
  chipValue: (shown, of) => `${shown} of ${of}`,
  removeField: (title) => `Show all ${title}`,
  result: (shown, total) => `${shown} of ${total}`,
}

/** One item a view can be scoped to. */
export interface ScopeOption {
  /** The row id, what `state.scope` holds. */
  value: string
  /** What the Scope field lists. */
  label: string
}

export interface DataViewToolbarProps<T> {
  /** lif only: laid over the bar row (a selection bar). The row keeps its room and hides while this holds a `[data-slot=row-cover]` element. */
  cover?: ReactNode
  /** The view's state; the toolbar reads search, include and exclude values and sort keys. */
  state: DataViewState
  /** Gets the whole next state. */
  onChange: (state: DataViewState) => void
  /** The columns of the view. Those with a `facet` offer a filter; all can sort. */
  columns: readonly Column<T>[]
  /** The rows of the view, before search and filters: they give the counts and the total. */
  rows: readonly T[]
  /** The number of rows that pass, when the host counts (a server does, or `ready` and `scope` narrow the rows). Default: search, include and exclude values applied to `rows`. */
  shown?: number
  /**
   * The host has already applied the search text to `rows` (a server did, with its own syntax), so the toolbar does not apply it again to count:
   * the value counts and "N of M" read the rows as given. The box still shows and edits `state.search`. Such a host also passes `total` (the rows before the search), because `rows.length` is then only the rows found. Default: the search is applied to `rows`.
   */
  searched?: boolean
  /** The number of rows in all. Default: `rows.length`. */
  total?: number
  labels?: Partial<DataViewToolbarLabels>
  /** Content before the group, on its row. */
  before?: ReactNode
  /** Content at the end of the group, inside its border (a column menu, say). */
  menu?: ReactNode
  /** Content right after the group: a host toggle. */
  extra?: ReactNode
  /** The groups after Search, Filter and Sort, each behind a thin divider (a narrow bar drops the dividers and keeps the order). */
  groups?: readonly ReactNode[]
  /** The rows the view can be limited to (`state.scope`): the Filter menu gets a Scope field that sets one. Leave it out for a view without scopes. */
  scopes?: readonly ScopeOption[]
  /** The view takes an order. `false` leaves out the Sort button, for a view whose places the server sets. Default: `true`. (lif, beans-hr5l) */
  sortable?: boolean
  /**
   * How the view is ordered when no sort key is set, as a phrase ("status, then priority, type and title"). With it the Sort button names the order ("Sort: Default", then "Sort: <title of the first key>")
   * and the Sort popover says the default in a muted line above the add button. Default: the button says "Sort" and the popover has no line. (FEK f2c1764, beans-td3t.)
   */
  defaultOrder?: string
  /** Content after that, at the end of the row. It stands right after the groups, so the bar ends with it. Pass icon `Button`s. */
  after?: ReactNode
  /** lif (beans-6j62): content at the end of the open search field (where it looks). A folded search shows none. */
  searchEnd?: ReactNode
  /** Chips of the host (a scope, say), shown with the filter chips. */
  extraChips?: ReactNode
  /** What Clear all does. Default: `clearAll`, which empties the search, the filters and both flags. */
  clear?: (state: DataViewState) => DataViewState
  /** Whether Clear all has something to clear. Default: a search, a chip or a flag is set. */
  active?: boolean
  /** The look of one value in a chip and in the value list, for a mark (a status dot, say). Default: the text. */
  renderValue?: (field: string, value: string) => ReactNode
  className?: string
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
/** The icon bar's Filter and Sort triggers: an icon `Button` that grows to make room for its count. */
const ICON_CELL = "w-auto min-w-(--control-height) gap-1 px-1.5 data-popup-open:bg-inset data-popup-open:text-text"
const ICON_COUNT = "text-xs font-semibold text-brand"
/** A thin line between two groups of the icon bar. A narrow bar has no room for it. */
const Divider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border @max-md:hidden" />

const loadPopovers = () => import("./data-view-toolbar-popovers")

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-none stroke-current stroke-2">
    {children}
  </svg>
)
const FilterIcon = () => (
  <Icon>
    <path d="M2 3h12L9.5 8.5V13l-3 1V8.5z" />
  </Icon>
)
const SortIcon = () => (
  <Icon>
    <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5M11 3v10M8.5 10.5 11 13l2.5-2.5" />
  </Icon>
)
const SearchIcon = () => (
  <Icon>
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.2 10.2 3.3 3.3" />
  </Icon>
)

export function DataViewToolbar<T>({
  state,
  onChange,
  columns,
  rows,
  shown,
  searched,
  total,
  labels: given,
  before,
  menu,
  extra,
  groups,
  scopes,
  defaultOrder,
  after,
  searchEnd,
  renderValue,
  className,
  extraChips,
  clear = clearAll,
  active: activeGiven,
  cover,
  sortable = true,
}: DataViewToolbarProps<T>) {
  const labels = useMemo(() => ({ ...DEFAULT_LABELS, ...given }), [given])
  const root = useRef<HTMLDivElement>(null)
  const filterPopup = usePopupTrigger(loadPopovers)
  const sortPopup = usePopupTrigger(loadPopovers)
  const chips = chipsOf(state, columns)
  // The Scope field is a filter field too: it counts on the Filter trigger like a chip.
  const filterCount = chips.length + (scopes && state.scope !== null ? 1 : 0)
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
  const remove = (button: HTMLButtonElement, field: string) => {
    focusRemove.current = [...(root.current?.querySelectorAll("[data-slot=chip] button") ?? [])].indexOf(button)
    onChange(resetField(state, field))
  }

  // The name of the Sort button (accessible name and tooltip) says the order: every key, or the order that holds without one.
  const keys = state.sort.length
  const order = state.sort.map((key) => columns.find((c) => c.id === key.id)?.title ?? key.id).join(", ") || labels.sortDefault
  const sortName = defaultOrder === undefined ? (keys ? labels.sortSet(keys) : labels.sort) : keys ? labels.sortOrderSet(order, keys) : labels.sortOrder(order)
  // Clear all and the row below the bar need a chip: a search alone is cleared in its field. The row then only holds the result line of a phone.
  const chipped = chips.length > 0 || Boolean(extraChips)

  const active = activeGiven ?? hasFilter(state, columns)
  const clearButton = (
    <button
      type="button"
      onClick={() => {
        focusRemove.current = -1
        onChange(clear(state))
      }}
      title={labels.clearAll}
      className={cn("inline-flex min-h-(--control-height) items-center justify-center gap-1 rounded-md px-2 whitespace-nowrap text-text-muted hover:text-text", "underline", FOCUS)}
    >
      {labels.clearAll}
    </button>
  )
  const result = (
    <span role="status" data-slot="result" className={cn("whitespace-nowrap text-text-muted", !active ? "sr-only" : "@max-md:sr-only")}>
      {labels.result(counted, total ?? rows.length)}
    </span>
  )

  const slots = groups?.filter((group) => group) ?? []
  const divided = (group: ReactNode, i: number) => (
    <Fragment key={i}>
      <Divider />
      {group}
    </Fragment>
  )

  return (
    <div ref={root} className={cn("@container relative z-20 flex w-full flex-col gap-2", className)} data-slot="data-view-toolbar">
      <div className="relative has-data-[slot=row-cover]:*:first:invisible">
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 max-[28rem]:gap-x-1">
        {before}
        <div className="text-sm">{result}</div>
        {/* A narrow bar gives the open search field a row of its own; the buttons beside it then share the next row. */}
        <div role="group" aria-label={labels.group} className="inline-flex items-center gap-0.5 @max-md:has-[[data-slot=search][data-open]]:contents">
          <CompactSearch value={state.search} onChange={(search) => onChange({ ...state, search })} labels={labels} end={searchEnd} />
          <Button {...filterPopup.props} label={filterCount > 0 ? labels.filterSet(filterCount) : labels.filter} icon={FilterIcon} className={ICON_CELL}>
            {filterCount > 0 && (
              <span aria-hidden className={ICON_COUNT} data-slot="filter-count">
                {filterCount}
              </span>
            )}
          </Button>
          {sortable && (
            <Button {...sortPopup.props} label={sortName} icon={SortIcon} className={ICON_CELL}>
              {state.sort.length > 0 && (
                <span aria-hidden className={ICON_COUNT} data-slot="sort-count">
                  {state.sort.length}
                </span>
              )}
            </Button>
          )}
          {menu}
        </div>
        {extra}
        {slots.slice(0, -2).map(divided)}
        {/* The last two wrap together: "Keys and legend" never stands alone on a line. */}
        {slots.length > 0 && <div className="flex items-center gap-x-2 max-[28rem]:gap-x-1">{slots.slice(-2).map(divided)}</div>}
        {after}
      </div>
      {cover}
      </div>
      {(chipped || active) && (
        <div className={cn("flex flex-wrap items-center gap-2 text-sm", !chipped && "@md:hidden")}>
          {/* The result line of the bar moves here on a phone, where the bar has no room for it. */}
          {active && (
            <span aria-hidden className="whitespace-nowrap text-text-muted @md:hidden">
              {labels.result(counted, total ?? rows.length)}
            </span>
          )}
          {chips.map((chip) => {
            // One chip per field: how many of its values show. The button gives the field all its values back.
            const domain = domainOf(rows, columns, state, chip.field)
            const checked = checkedOf({ include: chip.include, exclude: chip.exclude }, domain)
            // A Yes/No flag names its shown values ("Blocked: Yes"); any other field counts them ("Status: 2 of 5").
            const value = columns.find((c) => c.id === chip.field)?.flag && checked.length > 0 ? checked.map((v) => text(chip.field, v)) : labels.chipValue(checked.length, domain.length)
            return (
              <span key={chip.field} data-slot="chip" className="inline-flex flex-wrap items-center gap-1 rounded-md border border-border bg-group px-2 py-1">
                <span className="font-semibold text-text-muted">{chip.title}:</span>
                <span className="inline-flex items-center gap-0.5 rounded bg-inset pl-1.5">
                  {value}
                  <button
                    type="button"
                    aria-label={labels.removeField(chip.title)}
                    onClick={(e) => remove(e.currentTarget, chip.field)}
                    className={cn("relative grid size-6 place-items-center rounded text-text-muted after:absolute after:-inset-[calc((var(--row-height)-1.5rem)/2)] hover:text-text", FOCUS)}
                  >
                    <Icon>
                      <path d="m4 4 8 8M12 4l-8 8" />
                    </Icon>
                  </button>
                </span>
              </span>
            )
          })}
          {extraChips}
          {chipped && active && clearButton}
        </div>
      )}
      {FilterPopover && (
        <FilterPopover
          {...filterPopup.popup}
          rows={rows}
          searched={searched}
          state={state}
          columns={columns}
          onChange={onChange}
          labels={labels}
          counted={counted}
          total={total ?? rows.length}
          renderValue={text}
          scopes={scopes}
          active={active}
          onClear={() => onChange(clear(state))}
        />
      )}
      {SortPopover && <SortPopover {...sortPopup.popup} state={state} columns={columns} onChange={onChange} labels={labels} counted={counted} total={total ?? rows.length} defaultOrder={defaultOrder} />}
    </div>
  )
}

/** The search of the icon bar: an icon button that opens into a field. A text keeps the field open; Escape clears it, then closes the field. */
function CompactSearch({ value, onChange, labels, end }: { value: string; onChange: (value: string) => void; labels: Pick<DataViewToolbarLabels, "search" | "searchPlaceholder" | "closeSearch">; end: ReactNode }) {
  const [asked, setAsked] = useState(false)
  const open = asked || value !== ""
  const field = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const focusField = useRef(false)
  useEffect(() => {
    if (open && focusField.current) field.current?.focus()
    focusField.current = false
  }, [open])
  const close = () => {
    setAsked(false)
    button.current?.focus()
  }
  return (
    <div data-slot="search" data-open={open || undefined} className={cn("flex items-center rounded-md border", open ? "border-border-strong bg-canvas has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus-ring @max-md:basis-full" : "border-transparent")}>
      <Button
        ref={button}
        icon={SearchIcon}
        label={open ? labels.closeSearch : labels.search}
        onClick={() => {
          if (open) {
            onChange("")
            close()
          } else {
            focusField.current = true
            setAsked(true)
          }
        }}
      />
      {open && (
        <input
          ref={field}
          type="search"
          aria-label={labels.search}
          placeholder={labels.searchPlaceholder ?? labels.search}
          value={value}
          // A field that has the focus stays open when its text goes, also one that a text in the address opened.
          onFocus={() => setAsked(true)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return
            e.preventDefault()
            if (value !== "") onChange("")
            else close()
          }}
          className="min-h-(--control-height) w-40 min-w-0 @max-3xl:w-24 bg-transparent pr-2 text-sm text-ellipsis text-text placeholder:text-text-muted focus-visible:outline-none @max-md:flex-1"
        />
      )}
      {open && end}
    </div>
  )
}
