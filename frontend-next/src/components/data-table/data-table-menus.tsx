import { Menu } from "@base-ui/react/menu"
import { useCallback, useId, useRef, type ReactNode, type RefObject } from "react"

import { Icon } from "@/components/ui/icon"
import { MENU_HEADING, MENU_KEY, MENU_ROW, MENU_SURFACE, MENU_TOUCH_BACKDROP } from "@/components/ui/menu-surface"
import { actionGlyph } from "@/lib/action-glyphs"
import type { MenuAt } from "@/lib/menu-at"
import { cn } from "@/lib/utils"

import type { Column, RowAction, TableView } from "./data-table-model"
import { withHidden } from "./data-table-view-edits"
import type { Highlight } from "./menu-trigger"

// The popups of the table's menus. `data-table.tsx` imports this file on the first press or focus of a trigger,
// so the Base UI menu code stays out of the first load. The triggers are plain buttons there; this file owns what opens.

const POPUP = cn("max-h-[min(28rem,70vh)] min-w-52 max-w-[min(24rem,var(--available-width))] overflow-auto wrap-anywhere", MENU_SURFACE)
export const ITEM = MENU_ROW

export const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-none stroke-current stroke-2">
    <path d="M3 8.5l3.5 3.5L13 4.5" />
  </svg>
)

/** What the trigger button hands to a popup. */
export interface PopupProps {
  /** The ID of the popup, which the open trigger names (`aria-controls`). */
  id?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The trigger: the popup sits at it, is named by it and returns the focus to it. */
  trigger: RefObject<HTMLButtonElement | null>
  /** The item that takes the focus when the menu has opened; none for a pointer open (the menu itself has it). */
  highlight: Highlight
  /** How a context menu asked for it (`lib/menu-at.ts`): then it may stand at the pointer and shows its head line. */
  at?: MenuAt
  align: "start" | "end"
  /** What the menu acts on, a line above the entries and then the menu's name; with `always` also on a plain press. */
  heading?: MenuHeading
  className?: string
  /** Where the focus goes when the menu closes; the trigger by default. `false`: an entry moves it itself. */
  finalFocus?: Menu.Popup.Props["finalFocus"]
  children: ReactNode
}

export interface MenuHeading {
  text: string
  always?: boolean
}

/** The popup of a menu opened by `useMenuTrigger`. */
export function MenuPopup({ id, open, onOpenChange, trigger, highlight, at, align, heading, className, finalFocus = trigger, children }: PopupProps) {
  const popup = useRef<HTMLDivElement>(null)
  // A menu opened by a key takes the focus as it is drawn: a letter typed at once picks an entry and is not lost on the trigger.
  const byKey = useRef(false)
  byKey.current = highlight !== null
  const drawn = useCallback((element: HTMLDivElement | null) => {
    popup.current = element
    if (byKey.current) element?.focus({ preventScroll: true })
  }, [])
  const headingId = useId()
  const head = heading && (at || heading.always) ? heading.text : undefined
  const point = at?.point
  return (
    <Menu.Root
      open={open}
      onOpenChange={(next, details) => {
        // A press on the trigger while the menu is open closes it through the trigger's own handler: not here too.
        // A real mouse never gets here (the open menu is modal, so the press lands on its backdrop); synthetic events from a test do.
        if (details.reason === "outside-press" && details.event.target instanceof Node && trigger.current?.contains(details.event.target)) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
      onOpenChangeComplete={(opened) => {
        // This runs when the menu has finished its entry: a person who is on an entry by then, in a submenu too, stays there.
        if (!opened || !highlight || document.activeElement?.matches('[role^="menuitem"]')) return
        const items = popup.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')
        items?.[highlight === "first" ? 0 : items.length - 1]?.focus()
      }}
    >
      <Menu.Portal>
        <Menu.Backdrop className={MENU_TOUCH_BACKDROP} />
        <Menu.Positioner
          anchor={point ? { getBoundingClientRect: () => new DOMRect(point.x, point.y) } : trigger}
          align={point ? "start" : align}
          sideOffset={point ? 0 : 4}
          className="z-50"
        >
          <Menu.Popup ref={drawn} id={id} className={cn(POPUP, className)} finalFocus={finalFocus} aria-labelledby={head !== undefined ? headingId : trigger.current?.id || undefined}>
            {head !== undefined && (
              <>
                {/* One line, cut: the entries give the width. */}
                <div id={headingId} role="presentation" data-slot="menu-heading" className={cn(MENU_HEADING, "w-0 min-w-full truncate")}>
                  {head}
                </div>
                <Menu.Separator className="my-1 h-px bg-border" />
              </>
            )}
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The popup to show and hide columns. The last visible column stays. */
export function ColumnsPopup<T>({
  popup,
  columns,
  view,
  onView,
  elsewhere,
}: {
  popup: Omit<PopupProps, "children" | "align">
  columns: readonly Column<T>[]
  view: TableView
  onView: (view: TableView) => void
  elsewhere?: Readonly<Record<string, string>>
}) {
  const visible = columns.filter((c) => !view.hidden.includes(c.id) && elsewhere?.[c.id] === undefined).length
  return (
    <MenuPopup {...popup} align="end">
      {columns.map((c) => {
        const hint = elsewhere?.[c.id]
        const shown = hint === undefined && !view.hidden.includes(c.id)
        return (
          <Menu.CheckboxItem
            key={c.id}
            checked={shown}
            disabled={hint !== undefined || (shown && visible < 2)}
            onCheckedChange={(on) => onView(withHidden(view, c.id, !on))}
            className={ITEM}
          >
            <span className="grid size-4 place-items-center"><Menu.CheckboxItemIndicator><Check /></Menu.CheckboxItemIndicator></span>
            {c.title}
            {hint !== undefined && <span className="ml-auto pl-3 text-xs text-text-muted">{hint}</span>}
          </Menu.CheckboxItem>
        )
      })}
    </MenuPopup>
  )
}

/** The actions popup of one row. An action that is off shows its reason under the label (a touch screen has no tooltip); the reason is its description. */
export function RowActionsPopup<T>({ popup, actions, data, heading }: { popup: Omit<PopupProps, "children" | "align">; actions: readonly RowAction<T>[]; data: T; heading?: MenuHeading }) {
  const reasonId = useId()
  // lif: the entries of an item menu carry the glyphs of `ItemMenu`.
  const glyphOf = (a: RowAction<T>) => {
    const glyph = a.glyph ?? actionGlyph(a.id)
    return glyph && <Icon glyph={glyph} size="small" />
  }
  const entry = (a: RowAction<T>): ReactNode =>
    a.items ? (
      <Menu.SubmenuRoot key={a.id}>
        <Menu.SubmenuTrigger className={cn(ITEM, "data-popup-open:bg-brand-soft")}>
          {glyphOf(a)}
          {a.label}
          <svg viewBox="0 0 16 16" aria-hidden className="ml-auto size-3.5 shrink-0 fill-none stroke-current stroke-2">
            <path d="M6 3.5 10.5 8 6 12.5" />
          </svg>
        </Menu.SubmenuTrigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={4} className="z-50">
            <Menu.Popup className={POPUP}>{entries(a.items)}</Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.SubmenuRoot>
    ) : (
      <Menu.Item
        key={a.id}
        className={cn(ITEM, a.appearance === "danger" && "text-status-danger")}
        data-appearance={a.appearance}
        aria-label={a.reason === undefined ? undefined : a.label}
        aria-describedby={a.reason === undefined ? undefined : `${reasonId}-${a.id}`}
        disabled={a.disabled?.(data) || a.reason !== undefined}
        onClick={() => a.run(data, popup.trigger.current)}
      >
        {glyphOf(a)}
        {a.reason === undefined ? (
          a.label
        ) : (
          <span className="grid">
            {a.label}
            <span id={`${reasonId}-${a.id}`} className="text-xs text-text-muted">
              {a.reason}
            </span>
          </span>
        )}
        {a.keys !== undefined && (
          <kbd aria-hidden data-single-key className={cn(MENU_KEY, "ml-auto")}>
            {a.keys}
          </kbd>
        )}
      </Menu.Item>
    )
  function entries(list: readonly RowAction<T>[]) {
    return list.flatMap((a) => (a.separated ? [<Menu.Separator key={`before-${a.id}`} className="my-1 h-px bg-border" />, entry(a)] : entry(a)))
  }
  return (
    <MenuPopup {...popup} align="end" heading={heading}>
      {entries(actions)}
    </MenuPopup>
  )
}
