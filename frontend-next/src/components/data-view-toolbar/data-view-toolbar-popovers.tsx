import { Popover } from "@base-ui/react/popover"
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"

import type { Column } from "@/components/data-table/data-table"
import { MAX_SORT, type DataViewState } from "@/components/data-view/data-view"
import { cn } from "@/lib/utils"
import type { DataViewToolbarLabels } from "./data-view-toolbar"
import {
  addSortKey,
  fieldValues,
  filterable,
  freeSortColumns,
  moveSortKey,
  removeSortKey,
  setSortKey,
  stateKey,
  toggleNot,
  toggleOnly,
} from "./data-view-toolbar-model"

// The popups of the toolbar. `data-view-toolbar.tsx` imports this file on the first hover, focus or press of the filter or sort
// trigger, so the Base UI popover code stays out of the first load.

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
const FIELD =
  "min-h-9 w-full rounded-md border border-border-strong bg-canvas px-3 text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
const ROW = "flex min-h-9 items-center gap-2 rounded-md px-2 text-sm"
/** Only and Not read as quiet text; with a pointer they show on the hovered or focused row, on touch they always show, and a chosen one stays. */
const QUIET = cn("min-h-8 rounded-md px-1.5 text-xs underline underline-offset-2", FOCUS)
const QUIET_HIDDEN = "text-text-muted [@media(hover:hover)]:opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100"
const SMALL = cn("grid size-8 shrink-0 place-items-center rounded-md border border-border-strong text-text hover:bg-inset disabled:opacity-40", FOCUS)

interface PopupProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Runs when the popup has closed, however it closed; a view that has moved on goes back to its start here. */
  onClosed?: () => void
  trigger: RefObject<HTMLButtonElement | null>
  title: string
  labels: DataViewToolbarLabels
  /** The result line (`labels.result`). The page behind a modal popup is inert, so it announces a change from in here. */
  result: string
  children: ReactNode
}

/** A popover under its trigger; under 640 px a sheet at the bottom of the screen. The focus stays inside while it is open. */
function Popup({ open, onOpenChange, onClosed, trigger, title, labels, result, children }: PopupProps) {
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
          className="z-50 max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:left-0! max-sm:w-full! max-sm:transform-none!"
        >
          <Popover.Popup
            finalFocus={trigger}
            aria-label={title}
            className="flex max-h-[min(30rem,70vh)] w-80 max-w-[calc(100vw-1rem)] flex-col gap-2 overflow-auto rounded-md border border-border bg-popover p-2 text-sm text-text shadow-md outline-none max-sm:max-h-[80vh] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
          >
            <p role="status" className="sr-only">
              {result}
            </p>
            {children}
            {/* Base UI traps the Tab key only when the popup holds a close part. It comes last, so the opening focus stays on the first field. */}
            <Popover.Close className={cn("min-h-9 self-end rounded-md px-3 text-text-muted hover:text-text", FOCUS)}>{labels.close}</Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

interface Common<T> {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RefObject<HTMLButtonElement | null>
  state: DataViewState
  columns: readonly Column<T>[]
  onChange: (state: DataViewState) => void
  labels: DataViewToolbarLabels
  /** The rows that pass the view and the rows of the view: the result line. */
  counted: number
  total: number
}

interface FilterProps<T> extends Common<T> {
  rows: readonly T[]
  searched?: boolean
  renderValue: (field: string, value: string) => ReactNode
}

const choiceSize = (state: DataViewState, id: string) => {
  const choice = Object.hasOwn(state.facets, id) ? state.facets[id] : undefined
  return choice ? choice.include.length + choice.exclude.length : 0
}

/** One popover: a searchable list of fields; a field opens its values with a count each, and Only and Not per value. */
export function FilterPopover<T>({ open, onOpenChange, trigger, state, columns, rows, searched, onChange, labels, counted, total, renderValue }: FilterProps<T>) {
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

  if (!column) {
    const shown = fields.filter((c) => c.title.toLowerCase().includes(needle))
    return (
      <Popup open={open} onOpenChange={onOpenChange} onClosed={back} trigger={trigger} title={labels.filter} labels={labels} result={labels.result(counted, total)}>
        <input autoFocus type="search" aria-label={labels.searchFields} placeholder={labels.searchFields} value={term} onChange={(e) => setTerm(e.target.value)} className={FIELD} />
        <ul aria-label={labels.fields} className="flex flex-col">
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  setField(c.id)
                  setTerm("")
                }}
                className={cn(ROW, "w-full justify-between text-left hover:bg-inset", FOCUS)}
              >
                {c.title}
                {choiceSize(state, c.id) > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-text">{choiceSize(state, c.id)}</span>}
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="px-2 py-1 text-text-muted">{labels.noFields}</p>}
      </Popup>
    )
  }

  const values = fieldValues(rows, state, columns, column.id, searched).filter((v) => (v.value === "" ? labels.noValue : v.value).toLowerCase().includes(needle))
  const choice = Object.hasOwn(state.facets, column.id) ? state.facets[column.id] : undefined
  return (
    <Popup open={open} onOpenChange={onOpenChange} onClosed={back} trigger={trigger} title={column.title} labels={labels} result={labels.result(counted, total)}>
      <div className="flex items-center gap-2">
        <button type="button" aria-label={labels.back} onClick={back} className={SMALL}>
          <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 fill-none stroke-current stroke-2">
            <path d="M10 3 5 8l5 5" />
          </svg>
        </button>
        <span className="font-semibold">{column.title}</span>
      </div>
      <input autoFocus type="search" aria-label={labels.searchValues} placeholder={labels.searchValues} value={term} onChange={(e) => setTerm(e.target.value)} className={FIELD} />
      <ul aria-label={column.title} className="flex flex-col">
        {values.map(({ value, count }, index) => {
          const only = choice?.include.includes(value) ?? false
          const not = choice?.exclude.includes(value) ?? false
          const name = value === "" ? labels.noValue : value
          const hits = `${uid}-${index}`
          return (
            <li key={value} data-empty={count === 0 || undefined} className={cn(ROW, "group/row justify-between", "hover:bg-inset focus-within:bg-inset")}>
              <label className={cn("flex min-w-0 flex-1 items-center gap-2 py-1", count === 0 && "text-text-muted")}>
                <input type="checkbox" aria-label={name} aria-describedby={hits} checked={only} onChange={() => onChange(toggleOnly(state, column.id, value))} className={cn("size-4 shrink-0 accent-brand", FOCUS)} />
                <span className={cn("min-w-0 truncate", not && "line-through")}>{renderValue(column.id, value)}</span>
              </label>
              <span aria-hidden className="text-text-muted tabular-nums">
                {count}
              </span>
              <span id={hits} className="sr-only">
                {labels.hits(count)}
              </span>
              <button
                type="button"
                aria-pressed={only}
                aria-label={labels.onlyValue(name)}
                aria-describedby={hits}
                onClick={() => onChange(toggleOnly(state, column.id, value))}
                className={cn(QUIET, only ? "font-semibold text-brand opacity-100" : QUIET_HIDDEN)}
              >
                {labels.only}
              </button>
              <button
                type="button"
                aria-pressed={not}
                aria-label={labels.notValue(name)}
                aria-describedby={hits}
                onClick={() => onChange(toggleNot(state, column.id, value))}
                className={cn(QUIET, not ? "font-semibold text-status-danger opacity-100" : QUIET_HIDDEN)}
              >
                {labels.not}
              </button>
            </li>
          )
        })}
      </ul>
      {values.length === 0 && <p className="px-2 py-1 text-text-muted">{labels.noValues}</p>}
    </Popup>
  )
}

/** One popover: up to three sort keys, each with field, direction, move up and down and remove, and a button to add a key. */
export function SortPopover<T>({ open, onOpenChange, trigger, state, columns, onChange, labels, counted, total, defaultOrder }: Common<T> & { defaultOrder?: string }) {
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
    <Popup open={open} onOpenChange={onOpenChange} trigger={trigger} title={labels.sort} labels={labels} result={labels.result(counted, total)}>
      <div ref={root} className="flex flex-col gap-2">
        <ol aria-label={labels.sort} className="flex flex-col gap-2">
          {state.sort.map((key, i) => {
            const n = i + 1
            return (
              <li key={i} data-row={i} aria-label={labels.sortKey(n)} className="flex items-center gap-1">
                <select
                  data-act="field"
                  aria-label={labels.sortField(n)}
                  value={key.id}
                  onChange={(e) => onChange(setSortKey(state, i, { ...key, id: e.target.value }))}
                  className={cn(FIELD, "min-w-0 flex-1")}
                >
                  {freeSortColumns(state, columns, i).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label={labels.direction(n, key.desc)}
                  onClick={() => onChange(setSortKey(state, i, { ...key, desc: !key.desc }))}
                  className={cn(SMALL, "w-auto px-2 text-xs")}
                >
                  {key.desc ? labels.descending : labels.ascending}
                </button>
                <button
                  type="button"
                  data-act="up"
                  aria-label={labels.moveUp(n)}
                  disabled={i === 0}
                  onClick={() => change(moveSortKey(state, i, -1), [act(i - 1, "up"), act(i - 1, "down")])}
                  className={SMALL}
                >
                  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 fill-none stroke-current stroke-2">
                    <path d="m3 10 5-5 5 5" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-act="down"
                  aria-label={labels.moveDown(n)}
                  disabled={i === state.sort.length - 1}
                  onClick={() => change(moveSortKey(state, i, 1), [act(i + 1, "down"), act(i + 1, "up")])}
                  className={SMALL}
                >
                  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 fill-none stroke-current stroke-2">
                    <path d="m3 6 5 5 5-5" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-act="remove"
                  aria-label={labels.removeKey(n)}
                  onClick={() => change(removeSortKey(state, i), [act(i, "remove"), act(i - 1, "remove"), "[data-act=add]"])}
                  className={SMALL}
                >
                  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 fill-none stroke-current stroke-2">
                    <path d="m4 4 8 8M12 4l-8 8" />
                  </svg>
                </button>
              </li>
            )
          })}
        </ol>
        {defaultOrder !== undefined && <p className="text-sm text-text-muted">{labels.sortNote(defaultOrder)}</p>}
        <button
          type="button"
          data-act="add"
          disabled={state.sort.length >= MAX_SORT || freeSortColumns(state, columns, state.sort.length).length === 0}
          onClick={() => change(addSortKey(state, columns), [act(state.sort.length, "field")])}
          className={cn("min-h-9 rounded-md border border-border-strong px-3 hover:bg-inset disabled:opacity-40", FOCUS)}
        >
          {labels.addKey}
        </button>
      </div>
    </Popup>
  )
}
