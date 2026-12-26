import { Popover } from "@base-ui/react/popover"
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, Search, Target, X } from "lucide-react"
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"

import "@/lib/keyboard-inset"
import type { Column } from "@/components/data-table/data-table"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Icon } from "@/components/ui/icon"
import { MENU_FIELD, MENU_FIELD_INPUT, MENU_FOOTER, MENU_MARKER, MENU_ROW, MENU_SURFACE } from "@/components/ui/menu-surface"
import { MAX_SORT, type DataViewState } from "@/components/data-view/data-view"
import { cn } from "@/lib/utils"
import type { BarLabelKey, BarLabels, DataViewToolbarLabels, ScopeOption } from "./data-view-toolbar"
import { filterable, stateKey, checkedOf } from "./data-view-toolbar-model"
import { addSortKey, fieldValues, freeSortColumns, moveSortKey, removeSortKey, setSortKey, withChecked } from "./data-view-toolbar-popover-model"

// The popups of the toolbar. `data-view-toolbar.tsx` imports this file on the first hover, focus or press of the filter or sort
// trigger, so the Base UI popover code stays out of the first load. The look is the shared menu surface (`ui/menu-surface.ts`).

const SELECT = cn(MENU_FIELD_INPUT, "min-h-(--control-height) rounded-sm bg-group px-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus-ring")
const FOOTER_BUTTON = "w-full justify-start px-2"

/** A finger opens no keyboard by opening a popover: the focus goes to the popup, not to its search field. */
const coarse = () => window.matchMedia("(pointer: coarse)").matches

interface PopupProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Runs when the popup has closed, however it closed; a view that has moved on goes back to its start here. */
  onClosed?: () => void
  trigger: RefObject<HTMLButtonElement | null>
  title: string
  /** The result line (`labels.result`). The page behind a modal popup is inert, so it announces a change from in here. */
  result: string
  children: ReactNode
}

/**
 * A popover under its trigger; under 640 px a sheet at the bottom of the screen. Escape, a press outside and the trigger close it:
 * it has no Close button. The focus leaves it with Tab, which closes it.
 */
function Popup({ open, onOpenChange, onClosed, trigger, title, result, children }: PopupProps) {
  const self = useRef<HTMLDivElement>(null)
  return (
    <Popover.Root
      open={open}
      modal="trap-focus"
      onOpenChangeComplete={(next) => {
        if (!next) onClosed?.()
      }}
      onOpenChange={(next, details) => {
        // A press on the trigger while the popup is open closes it through the trigger's own handler: not here too. The press is an
        // outside press, and the focus that moves to the trigger a focus-out; both would close the popup, and the click then open it again.
        const to = details.reason === "outside-press" ? details.event.target : details.reason === "focus-out" ? (details.event as FocusEvent).relatedTarget : null
        if (to instanceof Node && trigger.current?.contains(to)) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
    >
      <Popover.Portal>
        <Popover.Backdrop className="fixed inset-0 z-40 bg-scrim sm:hidden" />
        <Popover.Positioner
          anchor={trigger}
          align="start"
          sideOffset={4}
          // The padding holds a wide and low window (a phone in landscape) above the home indicator; under 640 px the sheet has its own.
          className="z-50 pb-[env(safe-area-inset-bottom)] max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:left-0! max-sm:w-full! max-sm:transform-none! max-sm:pb-[max(env(safe-area-inset-bottom),var(--notices-cover,0px),var(--keyboard-inset,0px))]"
        >
          {/* A sheet on a phone keeps to what the keyboard and a notice leave. While the keyboard is up it takes all of that, so the
              search field stays where it is when the results get fewer (without a keyboard the minimum is 0). */}
          <Popover.Popup
            ref={self}
            initialFocus={coarse() ? self : undefined}
            finalFocus={trigger}
            aria-label={title}
            className={cn("flex max-h-[min(30rem,70vh)] w-72 max-w-[calc(100vw-1rem)] flex-col gap-0.5 overflow-auto max-sm:max-h-[min(80vh,calc(100dvh-max(env(safe-area-inset-bottom),var(--notices-cover,0px),var(--keyboard-inset,0px))-max(env(safe-area-inset-top),var(--keyboard-pan,0px))-0.5rem))] max-sm:min-h-[min(calc(var(--keyboard-inset,0px)*1000),calc(100dvh-max(env(safe-area-inset-bottom),var(--notices-cover,0px),var(--keyboard-inset,0px))-max(env(safe-area-inset-top),var(--keyboard-pan,0px))-0.5rem))] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none", MENU_SURFACE)}
          >
            <p role="status" className="sr-only">
              {result}
            </p>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The search field of a popover: a glyph and a bare input in an inset box, no frame. */
function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className={MENU_FIELD}>
      <Icon glyph={Search} size="small" />
      <input autoFocus={!coarse()} type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className={MENU_FIELD_INPUT} />
    </label>
  )
}

/** The texts only the popups show; the bar's own are `DEFAULT_LABELS`. */
const POPOVER_LABELS: Omit<DataViewToolbarLabels, BarLabelKey> = {
  fields: "Fields",
  scope: "Scope",
  searchFields: "Search fields",
  searchValues: "Search values",
  noFields: "No field matches.",
  noValues: "No value matches.",
  all: "All",
  hits: (n) => `${n} ${n === 1 ? "hit" : "hits"}`,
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
  sortNote: (order) => `Default order: ${order}`,
}
const useLabels = (given: BarLabels): DataViewToolbarLabels => useMemo(() => ({ ...POPOVER_LABELS, ...given }) as DataViewToolbarLabels, [given])

interface Common<T> {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RefObject<HTMLButtonElement | null>
  state: DataViewState
  columns: readonly Column<T>[]
  onChange: (state: DataViewState) => void
  labels: BarLabels
  /** The rows that pass the view and the rows of the view: the result line. */
  counted: number
  total: number
}

interface FilterProps<T> extends Common<T> {
  rows: readonly T[]
  searched?: boolean
  renderValue: (field: string, value: string) => ReactNode
  /** The rows the view can be limited to: a Scope field after the others picks one (`state.scope`). */
  scopes?: readonly ScopeOption[]
  /** Something is set that the reset row clears. */
  active: boolean
  /** The reset row of the field list: Clear all. */
  onClear: () => void
}

/** The id of the Scope field in the field list; no column has it. */
const SCOPE = "scope"

const choiceSize = (state: DataViewState, id: string) => {
  const choice = Object.hasOwn(state.facets, id) ? state.facets[id] : undefined
  return choice ? choice.include.length + choice.exclude.length : 0
}

/** One popover: a searchable list of fields; a field opens its values, each a checkbox with its count, and an All box above them. Checked values show. */
export function FilterPopover<T>({ open, onOpenChange, trigger, state, columns, rows, searched, onChange, labels: given, counted, total, renderValue, scopes, active, onClear }: FilterProps<T>) {
  const labels = useLabels(given)
  const [field, setField] = useState<string | null>(null)
  const [term, setTerm] = useState("")
  const uid = useId()
  const fields = filterable(columns, state.hidden)
  const column = fields.find((c) => c.id === field)
  const needle = term.trim().toLowerCase()

  // The next opening starts at the list of fields.
  const back = () => {
    setField(null)
    setTerm("")
  }

  const header = (title: string) => (
    <div className="flex items-center gap-1">
      <Button icon={ChevronLeft} label={labels.back} onClick={back} />
      <span className="font-semibold">{title}</span>
    </div>
  )

  if (scopes && field === SCOPE) {
    const options = scopes.filter((o) => o.label.toLowerCase().includes(needle))
    return (
      <Popup open={open} onOpenChange={onOpenChange} onClosed={back} trigger={trigger} title={labels.scope} result={labels.result(counted, total)}>
        {header(labels.scope)}
        <SearchField label={labels.searchValues} value={term} onChange={setTerm} />
        <ul aria-label={labels.scope} className="flex flex-col">
          {options.map((o) => (
            <li key={o.value}>
              <button type="button" aria-pressed={state.scope === o.value} onClick={() => onChange({ ...state, scope: state.scope === o.value ? null : o.value })} className={cn(MENU_ROW, "justify-between")}>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {state.scope === o.value && <Icon glyph={Check} size="small" />}
              </button>
            </li>
          ))}
        </ul>
        {options.length === 0 && <p className="px-2 py-1 text-text-muted">{labels.noValues}</p>}
        <div className={MENU_FOOTER}>
          <Button appearance="ghost" icon={X} disabled={state.scope === null} onClick={() => onChange({ ...state, scope: null })} className={FOOTER_BUTTON}>
            {labels.removeField(labels.scope)}
          </Button>
        </div>
      </Popup>
    )
  }

  if (!column) {
    const entries = [
      ...fields.map((c) => ({ id: c.id, title: c.title, glyph: c.glyph, set: choiceSize(state, c.id) })),
      ...(scopes ? [{ id: SCOPE, title: labels.scope, glyph: Target, set: state.scope === null ? 0 : 1 }] : [])
    ]
    const shown = entries.filter((c) => c.title.toLowerCase().includes(needle))
    return (
      <Popup open={open} onOpenChange={onOpenChange} onClosed={back} trigger={trigger} title={labels.filter} result={labels.result(counted, total)}>
        <SearchField label={labels.searchFields} value={term} onChange={setTerm} />
        <ul aria-label={labels.fields} className="flex flex-col">
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  setField(c.id)
                  setTerm("")
                }}
                className={MENU_ROW}
              >
                {c.glyph && <Icon glyph={c.glyph} size="small" />}
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                {c.set > 0 && <span className={MENU_MARKER}>{c.set}</span>}
                <Icon glyph={ChevronRight} size="small" dim />
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="px-2 py-1 text-text-muted">{labels.noFields}</p>}
        <div className={MENU_FOOTER}>
          <Button appearance="ghost" icon={X} disabled={!active} onClick={onClear} className={FOOTER_BUTTON}>
            {labels.clearAll}
          </Button>
        </div>
      </Popup>
    )
  }

  const all = fieldValues(rows, state, columns, column.id, searched)
  const domain = all.map((v) => v.value)
  const values = all.filter((v) => (v.value === "" ? labels.noValue : v.value).toLowerCase().includes(needle))
  const choice = Object.hasOwn(state.facets, column.id) ? state.facets[column.id] : undefined
  // Checked values show. Every change writes the unchecked values as the field's exclude list.
  const checked = checkedOf(choice, domain)
  const set = (next: string[]) => onChange(withChecked(state, column.id, domain, next))
  return (
    <Popup open={open} onOpenChange={onOpenChange} onClosed={back} trigger={trigger} title={column.title} result={labels.result(counted, total)}>
      {header(column.title)}
      <SearchField label={labels.searchValues} value={term} onChange={setTerm} />
      {domain.length > 0 && (
        <div className="px-2">
          <Checkbox checked={checked.length === domain.length} indeterminate={checked.length > 0 && checked.length < domain.length} onCheckedChange={() => set(checked.length === domain.length ? [] : domain)}>
            <span className="font-semibold">{labels.all}</span>
          </Checkbox>
        </div>
      )}
      <ul aria-label={column.title} className="flex flex-col">
        {values.map(({ value, count }, index) => {
          const hits = `${uid}-${index}`
          return (
            <li key={value} data-empty={count === 0 || undefined} className={cn(MENU_ROW, "justify-between py-0")}>
              <Checkbox checked={checked.includes(value)} aria-describedby={hits} onCheckedChange={(on) => set(on ? [...checked, value] : checked.filter((v) => v !== value))}>
                <span className={cn("min-w-0 flex-1 truncate", count === 0 && "text-text-muted")}>{renderValue(column.id, value)}</span>
              </Checkbox>
              <span aria-hidden className="text-text-muted tabular-nums">
                {count}
              </span>
              <span id={hits} className="sr-only">
                {labels.hits(count)}
              </span>
            </li>
          )
        })}
      </ul>
      {values.length === 0 && <p className="px-2 py-1 text-text-muted">{labels.noValues}</p>}
      <div className={MENU_FOOTER}>
        <Button appearance="ghost" icon={X} disabled={checked.length === domain.length} onClick={() => set(domain)} className={FOOTER_BUTTON}>
          {labels.removeField(column.title)}
        </Button>
      </div>
    </Popup>
  )
}

/** One popover: up to three sort keys, each with field, direction, move up and down and remove, and a button to add a key. */
export function SortPopover<T>({ open, onOpenChange, trigger, state, columns, onChange, labels: given, counted, total, defaultOrder }: Common<T> & { defaultOrder?: string }) {
  const labels = useLabels(given)
  const root = useRef<HTMLDivElement>(null)
  // Where the focus goes after the next change: the first of these selectors that finds an enabled element. A row that moves or
  // goes away takes its button along, so the focus would fall to the popup. The host may apply the change later: the target waits
  // for the content of the state to change, and it moves in the layout phase: Base UI takes the focus of a removed element to the popup right after the commit.
  const focusNext = useRef<string[]>([])
  const key = stateKey(state)
  useLayoutEffect(() => {
    for (const selector of focusNext.current) {
      const el = root.current?.querySelector<HTMLButtonElement>(selector)
      if (el && !el.disabled) {
        el.focus()
        break
      }
    }
    focusNext.current = []
  }, [key])
  const act = (row: number, name: string) => `[data-row="${row}"] [data-act="${name}"]`
  const change = (next: DataViewState, focus: string[]) => {
    focusNext.current = focus
    onChange(next)
  }

  return (
    <Popup open={open} onOpenChange={onOpenChange} trigger={trigger} title={labels.sort} result={labels.result(counted, total)}>
      <div ref={root} className="flex flex-col gap-1">
        <ol aria-label={labels.sort} className="flex flex-col gap-1">
          {state.sort.map((key, i) => {
            const n = i + 1
            return (
              <li key={i} data-row={i} aria-label={labels.sortKey(n)} className="flex items-center gap-0.5">
                <select
                  data-act="field"
                  aria-label={labels.sortField(n)}
                  value={key.id}
                  onChange={(e) => onChange(setSortKey(state, i, { ...key, id: e.target.value }))}
                  className={cn(SELECT, "flex-1")}
                >
                  {freeSortColumns(state, columns, i).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <Button icon={key.desc ? ArrowDown : ArrowUp} label={labels.direction(n, key.desc)} onClick={() => onChange(setSortKey(state, i, { ...key, desc: !key.desc }))} />
                <Button
                  icon={ChevronUp}
                  data-act="up"
                  label={labels.moveUp(n)}
                  disabled={i === 0}
                  onClick={() => change(moveSortKey(state, i, -1), [act(i - 1, "up"), act(i - 1, "down")])}
                />
                <Button
                  icon={ChevronDown}
                  data-act="down"
                  label={labels.moveDown(n)}
                  disabled={i === state.sort.length - 1}
                  onClick={() => change(moveSortKey(state, i, 1), [act(i + 1, "down"), act(i + 1, "up")])}
                />
                <Button
                  icon={X}
                  data-act="remove"
                  label={labels.removeKey(n)}
                  onClick={() => change(removeSortKey(state, i), [act(i, "remove"), act(i - 1, "remove"), "[data-act=add]"])}
                />
              </li>
            )
          })}
        </ol>
        {defaultOrder !== undefined && (
          <p data-slot="sort-note" className="px-2 py-1 text-meta text-text-muted">
            {labels.sortNote(defaultOrder)}
          </p>
        )}
        <div className={MENU_FOOTER}>
          <Button
            appearance="ghost"
            icon={Plus}
            data-act="add"
            disabled={state.sort.length >= MAX_SORT || freeSortColumns(state, columns, state.sort.length).length === 0}
            onClick={() => change(addSortKey(state, columns), [act(state.sort.length, "field")])}
            className={FOOTER_BUTTON}
          >
            {labels.addKey}
          </Button>
        </div>
      </div>
    </Popup>
  )
}
