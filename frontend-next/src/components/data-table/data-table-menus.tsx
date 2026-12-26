import { Menu } from "@base-ui/react/menu"
import { useId, useMemo, useRef, type ReactNode, type RefObject } from "react"

import { MENU_HEADING, MENU_KEY, MENU_ROW, MENU_SURFACE } from "@/components/ui/menu-surface"
import { cn } from "@/lib/utils"

import { MAX_SORT, type Column, type Facet, type RowAction, type TableView } from "./data-table-model"
import { withFacet, withHidden, withSortOnly, withSortThen } from "./data-table-view-edits"
import type { DataTableLabels, MenuLabelKey, TableLabels } from "./data-table"
import type { Highlight } from "./menu-trigger"

// The popups of the table's menus. `data-table.tsx` imports this file on the first press or focus of a trigger,
// so the Base UI menu code stays out of the first load. The triggers are plain buttons there; this file owns what opens.

const POPUP = cn("max-h-[min(28rem,70vh)] min-w-52 max-w-[min(24rem,var(--available-width))] overflow-auto wrap-anywhere", MENU_SURFACE)
export const ITEM = MENU_ROW
export const GROUP_LABEL = MENU_HEADING

export const Check = () => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3.5 shrink-0 fill-none stroke-current stroke-2">
    <path d="M3 8.5l3.5 3.5L13 4.5" />
  </svg>
)

/** What the trigger button hands to a popup. */
export interface PopupProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The trigger: the popup sits at it, is named by it and returns the focus to it. */
  trigger: RefObject<HTMLButtonElement | null>
  /** The item that takes the focus when the menu has opened; none for a pointer open (the menu itself has it). */
  highlight: Highlight
  align: "start" | "end"
  /** Where the focus goes when the menu closes; the trigger by default. `false`: an entry moves it itself. */
  finalFocus?: Menu.Popup.Props["finalFocus"]
  children: ReactNode
}

/** The popup of a menu opened by `useMenuTrigger`. */
export function MenuPopup({ open, onOpenChange, trigger, highlight, align, finalFocus = trigger, children }: PopupProps) {
  const popup = useRef<HTMLDivElement>(null)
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
        if (!opened || !highlight) return
        const items = popup.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')
        items?.[highlight === "first" ? 0 : items.length - 1]?.focus()
      }}
    >
      <Menu.Portal>
        <Menu.Positioner anchor={trigger} align={align} sideOffset={4} className="z-50">
          <Menu.Popup ref={popup} className={POPUP} finalFocus={finalFocus} aria-labelledby={trigger.current?.id || undefined}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** The texts only the header menus show; the table's own are `DEFAULT_LABELS` there. */
const MENU_LABELS: Pick<DataTableLabels, MenuLabelKey> = {
  sort: "Sort",
  sortAscending: "Ascending",
  sortDescending: "Descending",
  sortThen: "Then sort by this column",
  sortClear: "Remove sort",
  sortFull: `At most ${MAX_SORT} sort keys.`,
  filter: (title) => `Filter ${title}`,
  noValue: "No value",
  hideColumn: "Hide column",
}

/** The popup of one column header: sort, the facet filter with counts, hide. A pick of a filter value keeps the menu open. */
export function HeaderPopup<T>({
  popup,
  column,
  facet,
  chosen,
  sort,
  canHide,
  labels: given,
  onView,
  view,
}: {
  popup: Omit<PopupProps, "children" | "align">
  column: Column<T>
  facet: Facet | undefined
  chosen: readonly string[]
  sort: { rank: number | null; desc: boolean | null }
  canHide: boolean
  labels: TableLabels
  view: TableView
  onView: (view: TableView) => void
}) {
  const labels = useMemo<DataTableLabels>(() => ({ ...MENU_LABELS, ...given }) as DataTableLabels, [given])
  // The radio shows a direction only when this column is the sole key; as one of several keys it has none, so a pick always applies.
  const direction = view.sort.length === 1 && sort.desc !== null ? (sort.desc ? "desc" : "asc") : ""
  const full = sort.desc === null && view.sort.length >= MAX_SORT
  const fullId = useId()
  return (
    <MenuPopup {...popup} align="start">
      <Menu.Group>
        <Menu.GroupLabel className={GROUP_LABEL}>{labels.sort}</Menu.GroupLabel>
        <Menu.RadioGroup value={direction} onValueChange={(v) => onView(withSortOnly(view, column.id, v === "desc"))}>
          <Menu.RadioItem value="asc" className={ITEM}>
            <span className="grid size-4 place-items-center"><Menu.RadioItemIndicator><Check /></Menu.RadioItemIndicator></span>
            {labels.sortAscending}
          </Menu.RadioItem>
          <Menu.RadioItem value="desc" className={ITEM}>
            <span className="grid size-4 place-items-center"><Menu.RadioItemIndicator><Check /></Menu.RadioItemIndicator></span>
            {labels.sortDescending}
          </Menu.RadioItem>
        </Menu.RadioGroup>
        <Menu.Item
          className={cn(ITEM, "pl-8", full && "py-1")}
          disabled={full}
          aria-label={full ? labels.sortThen : undefined}
          aria-describedby={full ? fullId : undefined}
          onClick={() => onView(withSortThen(view, column.id))}
        >
          {full ? (
            <span className="grid">
              {labels.sortThen}
              <span id={fullId} className="text-xs text-text-muted">
                {labels.sortFull}
              </span>
            </span>
          ) : (
            labels.sortThen
          )}
        </Menu.Item>
        {sort.desc !== null && (
          <Menu.Item className={cn(ITEM, "pl-8")} onClick={() => onView(withSortOnly(view, column.id, null))}>
            {labels.sortClear}
          </Menu.Item>
        )}
      </Menu.Group>
      {facet && (
        <>
          <Menu.Separator className="my-1 h-px bg-border" />
          <Menu.Group>
            <Menu.GroupLabel className={GROUP_LABEL}>{labels.filter(column.title)}</Menu.GroupLabel>
            {facet.options.map(([value, count]) => (
              <Menu.CheckboxItem
                key={value}
                checked={chosen.includes(value)}
                onCheckedChange={(on) => onView(withFacet(view, column.id, on ? [...chosen, value] : chosen.filter((c) => c !== value)))}
                className={ITEM}
              >
                <span className="grid size-4 place-items-center"><Menu.CheckboxItemIndicator><Check /></Menu.CheckboxItemIndicator></span>
                <span className="min-w-0 flex-1 truncate">{value === "" ? labels.noValue : value}</span>
                <span className="pl-3 text-xs text-text-muted tabular-nums">{count}</span>
              </Menu.CheckboxItem>
            ))}
          </Menu.Group>
        </>
      )}
      <Menu.Separator className="my-1 h-px bg-border" />
      <Menu.Item className={cn(ITEM, "pl-8")} disabled={!canHide} onClick={() => onView(withHidden(view, column.id, true))}>
        {labels.hideColumn}
      </Menu.Item>
    </MenuPopup>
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
export function RowActionsPopup<T>({ popup, actions, data }: { popup: Omit<PopupProps, "children" | "align">; actions: readonly RowAction<T>[]; data: T }) {
  const reasonId = useId()
  const entry = (a: RowAction<T>): ReactNode =>
    a.items ? (
      <Menu.SubmenuRoot key={a.id}>
        <Menu.SubmenuTrigger className={cn(ITEM, "data-popup-open:bg-brand-soft")}>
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
        className={cn(ITEM, a.appearance === "danger" && "text-status-danger", a.reason !== undefined && "py-1")}
        data-appearance={a.appearance}
        aria-label={a.reason === undefined ? undefined : a.label}
        aria-describedby={a.reason === undefined ? undefined : `${reasonId}-${a.id}`}
        disabled={a.disabled?.(data) || a.reason !== undefined}
        onClick={() => a.run(data, popup.trigger.current)}
      >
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
    <MenuPopup {...popup} align="end">
      {entries(actions)}
    </MenuPopup>
  )
}
