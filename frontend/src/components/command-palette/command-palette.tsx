import { Autocomplete } from "@base-ui/react/autocomplete"
import { Dialog } from "@base-ui/react/dialog"
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react"

import { singleKeysOn } from "@/lib/single-keys"
import { cn } from "@/lib/utils"

export type CommandPaletteRow = {
  /** Unique over all groups; keeps a row active while the list changes. */
  id: string
  name: string
  icon?: ReactNode
  /** The present value or another short note after the name. */
  detail?: ReactNode
  /** Further content at the end of the row, for example an id and a status. */
  meta?: ReactNode
  /** The key that does the same, for example `s`. Hidden on a phone and on a row that is off; not part of the name of the row. */
  keyHint?: string
  /**
   * The row cannot run. It stays reachable. A text is the reason: shown where the key stands (on a phone below the name) and
   * read as the description of the row. `true` switches a row off without a reason.
   */
  off?: string | boolean
  /** The row is the answer to an earlier text and its successor is on the way: off, dim and never drawn as the active one. */
  waiting?: boolean
  /** A row that is off takes the active place all the same when it is the first that could: Enter then runs nothing, also no later row. */
  hold?: boolean
  /** Marks the value that holds now with a check mark. */
  current?: boolean
  /** Called for Enter, click and tap, never for a row that is off. The palette stays open; the host closes it. */
  onRun?: () => void
}

export type CommandPaletteGroup = {
  id: string
  heading: ReactNode
  /** A sentence under the heading, in normal case, for example why there are no rows. */
  note?: ReactNode
  rows: readonly CommandPaletteRow[]
}

/** The one level below the list, for example the choice of a value. */
export type CommandPaletteStep = {
  id: string
  /** Stands before the field, on the button that leads back. */
  label: string
  placeholder?: string
  /** The row that is active when the step opens, usually the present value. */
  activeRowId?: string
}

export type CommandPaletteLabels = {
  /** The accessible name of the dialog and of the field. */
  name: string
  placeholder: string
  close: string
  back: (step: string) => string
  results: string
  /** The hint for the key that closes. */
  escape: string
  /** Read after the name of the current row. */
  current: string
}

const DEFAULT_LABELS: CommandPaletteLabels = {
  name: "Command palette",
  placeholder: "Type to search",
  close: "Close",
  back: (step) => `Back from ${step}`,
  results: "Results",
  escape: "Esc",
  current: "current",
}

export type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The text of the field. The host filters `groups` by it and clears it when it opens the palette anew. */
  text: string
  /** Called for typing, and with `""` and the former text on the way into and out of a step. */
  onTextChange: (text: string) => void
  /** The rows to show, already filtered and ordered. Groups may arrive or change at any time. */
  groups: readonly CommandPaletteGroup[]
  /** Set it to show a step, and pass the rows of the step as `groups`. Unset it when you open the palette anew. */
  step?: CommandPaletteStep
  /** The person asks to leave the step: unset `step`. */
  onStepBack?: () => void
  /** A line under the field that says what the rows act on. Read when the palette opens. */
  context?: ReactNode
  /** Between the context and the list, for example an alert after a refused run. */
  notice?: ReactNode
  /** A message above the rows, announced politely, for example that nothing matches. Shown whenever it is passed. */
  empty?: ReactNode
  /** A line under the list, announced politely, for example what the last run did. */
  foot?: ReactNode
  /** Said to a screen reader and not shown, for example how many rows the text found. */
  announce?: ReactNode
  /**
   * Enter in the field ran nothing because no row can run: there is none, or all are off and the person did not move to one.
   * A host that waits for a late answer notes this and drops the note on the next `onTextChange`.
   */
  onEnterWithoutRow?: () => void
  /** The person pressed an arrow key to move to another row. A host that waits after `onEnterWithoutRow` drops the wait. */
  onRowMove?: () => void
  labels?: Partial<CommandPaletteLabels>
  /** The element that gets focus on close (Base UI `finalFocus`). By default the one that had it before. */
  finalFocus?: Dialog.Popup.Props["finalFocus"]
  className?: string
}

/** Two runs closer than this, with no typing or moving in between, are one double press. */
const DOUBLE_PRESS_MS = 500

const ringClass = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
const buttonClass = cn("shrink-0 rounded-md px-2 py-1 text-text-muted hover:text-text max-sm:min-h-11 max-sm:min-w-11", ringClass)

/** The words of `text` marked by weight in `name`. */
function marked(name: string, text: string): ReactNode {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return name
  const pattern = new RegExp(`(${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "i")
  return name.split(pattern).map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))
}

function Row({ row, text, currentLabel, onRun, register }: { row: CommandPaletteRow; text: string; currentLabel: string; onRun: (row: CommandPaletteRow) => void; register: (id: string, element: HTMLElement | null) => void }) {
  const reasonId = useId()
  const off = row.waiting || (row.off !== undefined && row.off !== false)
  /** Everything of a row that is off recedes; its reason stays readable. */
  const dim = off && "opacity-50"
  const reason = typeof row.off === "string" ? row.off : null
  return (
    <Autocomplete.Item
      ref={(element: HTMLElement | null) => register(row.id, element)}
      value={row.id}
      aria-disabled={off || undefined}
      aria-describedby={reason ? reasonId : undefined}
      aria-keyshortcuts={off || !singleKeysOn() ? undefined : row.keyHint}
      onClick={() => onRun(row)}
      className={cn("flex min-h-9 cursor-default items-center gap-2 rounded-sm border-l-4 border-transparent py-1 pr-2 pl-1 outline-none select-none max-sm:min-h-11 max-sm:flex-wrap max-sm:gap-y-0", !row.waiting && "data-highlighted:border-brand data-highlighted:bg-brand-soft")}
    >
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center text-text-muted", dim)}>
        {row.icon}
      </span>
      <span className={cn("line-clamp-2 min-w-0 flex-1", off && "text-text-muted", dim)}>{marked(row.name, text)}</span>
      {row.detail && <span className={cn("max-w-[40%] truncate text-text-muted", dim)}>{row.detail}</span>}
      {row.meta && <span className={cn("flex shrink-0 items-center gap-2 text-text-muted", dim)}>{row.meta}</span>}
      {row.current && (
        <span className="flex shrink-0">
          <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8.5l3.5 3.5L13 5" />
          </svg>
          <span className="sr-only">{currentLabel}</span>
        </span>
      )}
      {reason ? (
        // Hidden from the name of the option; `aria-describedby` still reads it.
        <span id={reasonId} aria-hidden data-slot="reason" className="shrink-0 text-xs text-text-muted max-sm:order-last max-sm:basis-full max-sm:pl-6">
          {reason}
        </span>
      ) : (
        row.keyHint && !off && <kbd aria-hidden data-single-key className="min-w-5 shrink-0 rounded-sm border border-border-strong px-1 text-center font-mono text-xs text-text-muted max-sm:hidden pointer-coarse:hidden">{row.keyHint}</kbd>
      )}
    </Autocomplete.Item>
  )
}

/** The open palette. It mounts with the dialog, so every opening starts fresh. */
function Palette({ onOpenChange, text, onTextChange, groups, step, onStepBack, context, notice, empty, foot, announce, onEnterWithoutRow, onRowMove, labels, inputRef }: CommandPaletteProps & { labels: CommandPaletteLabels; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const elements = useRef(new Map<string, HTMLElement>())
  /** The row the person moved to; null lets the palette choose. */
  const chosen = useRef<string | null>(step?.activeRowId ?? null)
  const active = useRef<string | null>(null)
  const pointing = useRef(false)
  const lastRun = useRef<{ id: string; at: number } | null>(null)
  /** A run that may still be the first half of a double press. */
  const recent = useRef(0)
  const shownStep = useRef(step?.id)
  const before = useRef<{ text: string; row: string | null }>({ text: "", row: null })
  const rows = groups.flatMap((group) => group.rows)

  useLayoutEffect(() => {
    const former = shownStep.current
    if (former === step?.id) return
    shownStep.current = step?.id
    if (step) {
      if (former === undefined) before.current = { text, row: lastRun.current?.id ?? null }
      chosen.current = step.activeRowId ?? null
      onTextChange("")
    } else {
      chosen.current = before.current.row
      onTextChange(before.current.text)
      before.current = { text: "", row: null }
    }
  })

  // Base UI activates the first row, also one that is off, and has no prop for the active row. A pointer move on a row is
  // its own way to activate it, so the palette sends one to the row that shall be active.
  useLayoutEffect(() => {
    const target = rows.find((row) => row.id === chosen.current) ?? rows.find((row) => (!row.off && !row.waiting) || row.hold) ?? rows[0]
    const element = target && elements.current.get(target.id)
    if (!element || (active.current === target.id && element.hasAttribute("data-highlighted"))) return
    pointing.current = true
    element.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }))
    pointing.current = false
    element.scrollIntoView({ block: "nearest" })
  })

  const register = (id: string, element: HTMLElement | null) => {
    if (element) elements.current.set(id, element)
    else elements.current.delete(id)
  }

  const doubled = (now: number) => recent.current !== 0 && now - recent.current < DOUBLE_PRESS_MS

  const run = (row: CommandPaletteRow) => {
    if (row.off || row.waiting || !row.onRun) return
    const now = performance.now()
    if (doubled(now)) return
    recent.current = now
    lastRun.current = { id: row.id, at: now }
    // A row that ran stays the active one, also when the host then empties the text: the next Enter is not for a neighbour.
    chosen.current = row.id
    row.onRun()
  }

  const leave = () => (step ? onStepBack?.() : onOpenChange(false))

  const onKeyDownCapture = (event: KeyboardEvent) => {
    // An input method owns its keys: Enter commits the composition, Escape cancels it.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return event.stopPropagation()
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault()
      return event.stopPropagation()
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      recent.current = 0
      onRowMove?.()
    }
    // The second Enter of a double press must not start a wait in a step whose rows are still on the way.
    if (event.key === "Enter" && event.target === inputRef.current && !doubled(performance.now()) && rows.every((row) => (row.off || row.waiting) && !row.hold && row.id !== chosen.current)) onEnterWithoutRow?.()
    if (event.key === "Escape" || (event.key === "Backspace" && step && text === "" && event.target === inputRef.current)) {
      // Nothing behind the palette sees the key: it does not clear a search or close a drawer.
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) leave()
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onKeyDownCapture}>
      <Autocomplete.Root
        open
        inline
        // With `items`, Base UI reports when another row takes the active place.
        items={groups.map((group) => ({ items: group.rows.map((row) => row.id) }))}
        filter={null}
        autoHighlight="always"
        keepHighlight
        value={text}
        onValueChange={(next, details) => {
          // Base UI also writes the value of a pressed row; only the person writes the field.
          if (details.reason !== "input-change" && details.reason !== "input-clear") return
          chosen.current = null
          recent.current = 0
          onTextChange(next)
        }}
        onItemHighlighted={(value, details) => {
          active.current = (value as string | undefined) ?? null
          if (pointing.current || details.reason === "none") return
          chosen.current = active.current
          if (details.reason === "pointer") recent.current = 0
        }}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
          {step && (
            <button
              type="button"
              aria-label={labels.back(step.label)}
              onClick={() => {
                onStepBack?.()
                inputRef.current?.focus()
              }}
              className={cn(buttonClass, "flex items-center gap-1 border border-border-strong")}
            >
              <span aria-hidden>←</span>
              {step.label}
            </button>
          )}
          <Autocomplete.Input
            ref={inputRef}
            // The focus stays here, so the name of the field says which step it is in.
            aria-label={step ? `${labels.name}: ${step.label}` : labels.name}
            placeholder={step?.placeholder ?? labels.placeholder}
            // 16px on a phone: a smaller field makes iOS zoom the page on focus.
            className="h-9 min-w-0 flex-1 rounded-sm bg-transparent px-1 text-text placeholder:text-text-muted max-sm:h-11 max-sm:text-base"
          />
          <kbd aria-hidden className="shrink-0 font-mono text-xs text-text-muted max-sm:hidden pointer-coarse:hidden">
            {labels.escape}
          </kbd>
          <Dialog.Close className={cn(buttonClass, "sm:hidden")}>{labels.close}</Dialog.Close>
        </div>
        {context && (
          <Dialog.Description render={<div />} className="shrink-0 border-b border-border px-3 py-1.5 text-text-muted">
            {context}
          </Dialog.Description>
        )}
        {notice && <div className="shrink-0 px-3 py-2">{notice}</div>}
        <div role="status" className="shrink-0 px-3 py-2 text-text-muted empty:p-0">
          {empty}
        </div>
        <Autocomplete.List aria-label={labels.results} className="min-h-0 overflow-y-auto overscroll-contain p-1 empty:p-0">
          {groups.map((group) => (
            <Autocomplete.Group key={group.id}>
              {/* The note is part of the label: a group may hold no option, and then may hold nothing else either. */}
              <Autocomplete.GroupLabel className="px-2 pt-2 pb-1 text-xs font-semibold text-text-muted uppercase">
                {group.heading}
                {group.note && <span className="mt-1 block text-sm font-normal normal-case">{group.note}</span>}
              </Autocomplete.GroupLabel>
              {group.rows.map((row) => (
                <Row key={row.id} row={row} text={step ? "" : text} currentLabel={labels.current} onRun={run} register={register} />
              ))}
            </Autocomplete.Group>
          ))}
        </Autocomplete.List>
        <div role="status" className="shrink-0 px-3 py-2 text-text-muted not-empty:border-t not-empty:border-border empty:p-0">
          {foot}
        </div>
        <div role="status" className="sr-only">
          {announce}
        </div>
      </Autocomplete.Root>
    </div>
  )
}

/** The height that the on-screen keyboard leaves, for a phone browser that does not resize the page for it. */
function useVisibleHeight(element: HTMLElement | null) {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!element || !viewport) return
    const apply = () => element.style.setProperty("--visible-height", `${viewport.height}px`)
    apply()
    viewport.addEventListener("resize", apply)
    return () => viewport.removeEventListener("resize", apply)
  }, [element])
}

/**
 * A palette of actions and results in a modal dialog: one field, groups of rows, one step level. The focus stays in the field;
 * arrow keys reach every row, also one that is off and says why. The host passes all content and filters it.
 */
export function CommandPalette(props: CommandPaletteProps) {
  const labels = { ...DEFAULT_LABELS, ...props.labels }
  const inputRef = useRef<HTMLInputElement>(null)
  const [popup, setPopup] = useState<HTMLDivElement | null>(null)
  useVisibleHeight(popup)
  return (
    // Escape in the field is handled inside, so that it can leave a step first. With text selected the popup itself has the
    // focus and Base UI sees the key: there the step comes first too.
    <Dialog.Root
      open={props.open}
      onOpenChange={(open, details) => {
        if (open || details.reason !== "escape-key" || !props.step) return props.onOpenChange(open)
        details.cancel()
        props.onStepBack?.()
        inputRef.current?.focus()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop forceRender className="fixed inset-0 z-45 min-h-dvh bg-scrim" />
        <Dialog.Popup
          ref={setPopup}
          aria-label={labels.name}
          initialFocus={inputRef}
          // Base UI moves the focus here when the focused control inside vanishes; the keys work only in the field.
          // Not while the mouse is down on plain text, or the text could not be selected: then on mouse up, if nothing is.
          onFocus={(event) => event.target === event.currentTarget && !event.currentTarget.matches(":active") && inputRef.current?.focus()}
          onMouseUp={(event) => {
            const { ownerDocument } = event.currentTarget
            if (ownerDocument.activeElement === event.currentTarget && ownerDocument.getSelection()?.isCollapsed) inputRef.current?.focus()
          }}
          finalFocus={props.finalFocus}
          // A key on the popup itself (text is selected) belongs to the field. Escape stays with the dialog; a chord, a lone
          // modifier, Shift with an arrow and Tab stay, or the selection could not be copied or extended.
          onKeyDown={(event) => {
            const { key, target, currentTarget } = event
            if (target !== currentTarget || event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && key.startsWith("Arrow")) || ["Escape", "Tab", "Shift", "Control", "Meta", "Alt"].includes(key)) return
            inputRef.current?.focus()
            // A typed character follows the focus by itself; the keys of the list are sent on to the field.
            if (key === "Enter" || key.startsWith("Arrow")) {
              event.preventDefault()
              inputRef.current?.dispatchEvent(new KeyboardEvent("keydown", event.nativeEvent))
            }
          }}
          className={cn(
            // The top edge is fixed, so the field never moves while the list grows or shrinks.
            "fixed top-[15dvh] left-1/2 z-45 flex max-h-[60dvh] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-border bg-popover text-sm text-text shadow-md outline-none",
            "max-sm:top-0 max-sm:h-(--visible-height,100dvh) max-sm:pt-[env(safe-area-inset-top)] max-sm:pr-[env(safe-area-inset-right)] max-sm:pb-[max(0px,calc(env(safe-area-inset-bottom)-100dvh+var(--visible-height,100dvh)))] max-sm:pl-[env(safe-area-inset-left)] max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:border-0",
            props.className,
          )}
        >
          <Palette {...props} labels={labels} inputRef={inputRef} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
