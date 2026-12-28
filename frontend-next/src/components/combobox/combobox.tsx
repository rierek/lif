import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { useEffect, useMemo, useRef, useState } from "react"

import { cn } from "@/lib/utils"

import { createLoader, type Loaded, type LoadItems } from "./combobox-loader"
import { listing, splitMatch } from "./combobox-logic"

export type ComboboxLabels = {
  loading: string
  empty: string
  create: (text: string) => string
  more: (count: number) => string
  error: (message: string) => string
  /** Announced to screen readers when the list changes. */
  results: (count: number) => string
  /** The name of the button that removes a chosen item (`multiple` only). */
  remove: (label: string) => string
}

const DEFAULT_LABELS: ComboboxLabels = {
  loading: "Loading…",
  empty: "No matches",
  create: (text) => `Create "${text}"`,
  more: (count) => `${count} more, type to narrow the list`,
  error: (message) => `Could not load: ${message}`,
  results: (count) => (count === 1 ? "1 result" : `${count} results`),
  remove: (label) => `Remove ${label}`,
}

type Source<T> = { items: readonly T[]; loadItems?: undefined } | { loadItems: LoadItems<T>; items?: undefined }

/** One chosen item, or with `multiple` a list of them, shown as chips. */
type Choice<T> =
  | { multiple?: false; value: T | null; onValueChange: (value: T | null) => void }
  | { multiple: true; value: readonly T[]; onValueChange: (value: T[]) => void }

/** The input is named by the visible label (`aria-labelledby`) or by text (`aria-label`); one of the two is required. */
type Name = { "aria-labelledby": string; "aria-label"?: undefined } | { "aria-label": string; "aria-labelledby"?: undefined }

export type ComboboxProps<T> = Source<T> & Choice<T> & Name & {
  /** The text of an item: shown in the list and in the input, and matched against the typed text. */
  itemLabel: (item: T) => string
  /** Identifies an item; the chosen item and the list item with the same key are the same choice. */
  itemKey: (item: T) => string
  /** Secondary text beside the label of each option. */
  itemDetail?: (item: T) => string | undefined
  /** Offers the create option when no item has the typed text as its label. It is called with the trimmed text and never with `onValueChange`. */
  onCreate?: (text: string) => void
  /** A message for a text that must not be created. It takes the place of the create option. */
  validateCreate?: (text: string) => string | null | undefined
  /** How many options to render at most (default 50); `labels.more` counts the rest. */
  limit?: number
  /** Shows `labels.loading` instead of the list, as `loadItems` does while it runs. */
  loading?: boolean
  /** Wait in ms after the last key before `loadItems` is called (default 150). */
  debounceMs?: number
  /** Replaces the content of an option; `query` is the typed text. */
  renderItem?: (item: T, query: string) => React.ReactNode
  placeholder?: string
  onOpenChange?: (open: boolean) => void
  /** The list is open from the start, for a box opened by a button: the person sees the choices before typing. */
  defaultOpen?: boolean
  disabled?: boolean
  labels?: Partial<ComboboxLabels>
  /** For `<label htmlFor>`. */
  id?: string
  /** The id of text that describes the input; it is read with the input even while the rest of the page is hidden from assistive technology. */
  "aria-describedby"?: string
  /** Focuses the input when the combobox mounts, for one opened on request. */
  autoFocus?: boolean
  className?: string
  /** lif only: the list opens below this element (default the input), for a field with actions under it that the list must not cover. */
  popupAnchor?: React.RefObject<HTMLElement | null>
}

/** The option that stands for "create the typed text" in the list; it is never a value. */
class Create {
  constructor(readonly text: string) {}
}

const inputClass =
  "h-9 w-full min-w-0 rounded-md border border-border-strong bg-canvas px-3 text-sm text-text placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring data-disabled:opacity-60"
const popupClass =
  "flex max-h-(--available-height) w-(--anchor-width) min-w-48 flex-col overflow-hidden rounded-md border border-border bg-popover text-sm text-text shadow-md outline-none"
const chipsClass =
  "flex min-h-9 w-full flex-wrap items-center gap-1 rounded-md border border-border-strong bg-canvas px-1.5 py-1 text-sm text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring data-disabled:opacity-60"
const chipClass = "flex items-center gap-1 rounded-sm bg-inset py-0.5 pr-0.5 pl-2 text-text"
const chipRemoveClass =
  "inline-flex size-5 items-center justify-center rounded-sm text-text-muted hover:bg-brand-soft hover:text-text focus-visible:outline-2 focus-visible:outline-focus-ring"
const itemClass = "flex cursor-default items-baseline justify-between gap-3 rounded-sm px-2 py-1.5 pointer-coarse:min-h-11 pointer-coarse:items-center outline-none select-none data-highlighted:bg-brand-soft"
const noteClass = "px-3 py-2 text-text-muted empty:p-0"

/** The outcome of `loadItems` for the typed text, or null while the call for it is still due or running. */
function useLoaded<T>(loadItems: LoadItems<T> | undefined, delay: number, query: string, open: boolean): Loaded<T> | null {
  const latest = useRef(loadItems)
  useEffect(() => {
    latest.current = loadItems
  })
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null)
  const loader = useMemo(() => createLoader(() => latest.current!, delay, setLoaded), [delay])
  const loads = loadItems !== undefined
  useEffect(() => {
    if (!loads) return
    if (open) loader.request(query)
    else {
      loader.cancel()
      setLoaded(null)
    }
    return loader.cancel
  }, [loader, loads, open, query])
  return loaded?.query === query ? loaded : null
}

function Highlighted({ label, query }: { label: string; query: string }) {
  const [before, match, after] = splitMatch(label, query)
  return (
    <span>
      {before}
      {match && <mark className="bg-transparent font-semibold text-inherit">{match}</mark>}
      {after}
    </span>
  )
}

/**
 * Picks one item out of a short or very long list by typing, or creates a new one. A static `items` list is filtered here, ignoring case
 * and accents; `loadItems` is called after the typing pauses and its answer is shown as it is. Built on the Base UI combobox: arrow keys
 * move, Enter picks, Escape closes the list.
 */
export function Combobox<T>(props: ComboboxProps<T>) {
  const { itemLabel, itemKey, itemDetail, onCreate, validateCreate, limit = 50, loading = false, debounceMs = 150, renderItem, multiple = false } = props
  const labels = { ...DEFAULT_LABELS, ...props.labels }
  const [open, setOpen] = useState(props.defaultOpen ?? false)
  const [query, setQuery] = useState("")
  // Only a multiple choice owns its input text: Base UI closes the list after a filtered pick, and this item keeps it open and clears the text itself.
  const [text, setText] = useState("")
  const anchor = useRef<HTMLDivElement>(null)
  const loaded = useLoaded(props.loadItems, debounceMs, query, open)
  const pending = loading || (props.loadItems !== undefined && open && loaded === null)
  const error = pending ? null : (loaded?.error ?? null)

  const { shown, more, create, invalid } = listing({
    source: props.loadItems ? (loaded?.answer ?? []) : props.items,
    query,
    limit,
    label: itemLabel,
    filter: !props.loadItems,
    canCreate: onCreate !== undefined,
    validateCreate,
  })
  const createOption = useMemo(() => (create === null ? null : new Create(create)), [create])
  const listed = pending || error !== null
  const options: (T | Create)[] = listed ? [] : createOption ? [...shown, createOption] : [...shown]
  const note = pending ? labels.loading : error !== null ? labels.error(error) : invalid === null && shown.length === 0 && !create ? labels.empty : null

  // The create option is never a value: choosing it calls onCreate and the controlled value stays as it is.
  const onValueChange = (next: unknown) => {
    const created = (Array.isArray(next) ? next : [next]).find((option) => option instanceof Create)
    if (created) onCreate?.(created.text)
    else if (props.multiple) props.onValueChange(next as T[])
    else props.onValueChange(next as T | null)
  }

  const input = (
    <ComboboxPrimitive.Input
      id={props.id}
      aria-label={props["aria-label"]}
      aria-labelledby={props["aria-labelledby"]}
      aria-describedby={props["aria-describedby"]}
      autoFocus={props.autoFocus}
      placeholder={props.multiple && props.value.length > 0 ? undefined : props.placeholder}
      className={props.multiple ? "min-w-24 flex-1 bg-transparent px-1.5 py-1 text-text outline-none placeholder:text-text-muted" : cn(inputClass, props.className)}
    />
  )

  return (
    // `multiple` changes the shape of value and onValueChange; the root takes both through one cast.
    <ComboboxPrimitive.Root<T | Create, boolean>
      multiple={multiple}
      items={options}
      filteredItems={options}
      filter={null}
      autoHighlight
      defaultOpen={props.defaultOpen}
      value={props.value as never}
      onValueChange={onValueChange as never}
      itemToStringLabel={(item) => (item instanceof Create ? labels.create(item.text) : itemLabel(item))}
      isItemEqualToValue={(a, b) => a === b || (!(a instanceof Create) && !(b instanceof Create) && itemKey(a) === itemKey(b))}
      inputValue={multiple ? text : undefined}
      onInputValueChange={(next, details) => {
        if (multiple) setText(next)
        // The text Base UI writes for a chosen item of a single choice is the label, not a search.
        if (multiple || details.reason === "input-change") setQuery(next)
      }}
      onOpenChange={(next, details) => {
        if (!next && multiple && details.reason === "item-press") {
          details.cancel()
          setText("")
          setQuery("")
          return
        }
        setOpen(next)
        if (!next) setQuery("")
        props.onOpenChange?.(next)
      }}
      disabled={props.disabled}
    >
      {props.multiple ? (
        <ComboboxPrimitive.Chips ref={anchor} className={cn(chipsClass, props.className)}>
          {props.value.map((item) => (
            <ComboboxPrimitive.Chip key={itemKey(item)} className={chipClass}>
              <span>{itemLabel(item)}</span>
              <ComboboxPrimitive.ChipRemove aria-label={labels.remove(itemLabel(item))} className={chipRemoveClass}>
                <svg aria-hidden viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </ComboboxPrimitive.ChipRemove>
            </ComboboxPrimitive.Chip>
          ))}
          {input}
        </ComboboxPrimitive.Chips>
      ) : (
        input
      )}
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner sideOffset={4} anchor={multiple ? anchor : props.popupAnchor} className="z-50">
          <ComboboxPrimitive.Popup className={popupClass}>
            <ComboboxPrimitive.Status className="sr-only">{listed ? null : labels.results(shown.length + more)}</ComboboxPrimitive.Status>
            <ComboboxPrimitive.Empty className={noteClass}>{note}</ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="max-h-72 overflow-y-auto p-1 empty:hidden">
              {(option: T | Create) =>
                option instanceof Create ? (
                  <ComboboxPrimitive.Item key="create" value={option} className={itemClass}>
                    {labels.create(option.text)}
                  </ComboboxPrimitive.Item>
                ) : (
                  <ComboboxPrimitive.Item key={itemKey(option)} value={option} className={itemClass}>
                    {multiple && (
                      <ComboboxPrimitive.ItemIndicator className="order-first -mr-1 self-center">
                        <svg aria-hidden viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 8.5l3.5 3.5L13 5" />
                        </svg>
                      </ComboboxPrimitive.ItemIndicator>
                    )}
                    {renderItem ? (
                      renderItem(option, query)
                    ) : (
                      <>
                        <Highlighted label={itemLabel(option)} query={query} />
                        {itemDetail?.(option) && <span className="text-text-muted">{itemDetail(option)}</span>}
                      </>
                    )}
                  </ComboboxPrimitive.Item>
                )
              }
            </ComboboxPrimitive.List>
            {!listed && more > 0 && <div className={noteClass}>{labels.more(more)}</div>}
            {!listed && invalid !== null && (
              <div role="alert" className="px-3 py-2 text-status-danger">
                {invalid}
              </div>
            )}
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  )
}
