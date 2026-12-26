import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react"
import { reportLoaded, reportLoadFailed } from "@/components/ui/load-failed"
import { takeMenuAt, type MenuAt } from "@/lib/menu-at"

/** Where the focus goes when a keyboard opens the menu: the first item, or the last one for ArrowUp. A mouse or touch open has none. */
export type Highlight = "first" | "last" | null

/** A mouseup this long after the press that opened the menu picks the item under it; a quicker one is a click on the trigger. */
const PICK_AFTER = 200

/** A menu module by its loader: loaded once, and a failed load can be tried again. */
const modules = new WeakMap<() => Promise<unknown>, { value?: unknown; promise?: Promise<unknown> }>()
function moduleOf<M>(load: () => Promise<M>) {
  let entry = modules.get(load)
  if (!entry) modules.set(load, (entry = {}))
  const e = entry
  return {
    value: e.value as M | undefined,
    fetch: () =>
      ((e.promise ??= load().then(
        (m) => {
          reportLoaded()
          return (e.value = m)
        },
        (err) => {
          e.promise = undefined
          throw err
        },
      ))) as Promise<M>,
  }
}

/**
 * A menu trigger is a plain button: the Base UI menu code (about 45 kB gzip) is imported on its first focus, hover or press,
 * not with the first paint. `load` is a module-level `() => import("./my-menu")`, left out where the menu code is there already;
 * `mod` is that module once it is there, and
 * `popup` goes to `MenuPopup` of `data-table-menus`, so a host menu (a filter menu, say) loads the same way and shares the code.
 *
 * It opens like Base UI's `Menu.Trigger`: a mouse on press, touch and pen on click, Enter and Space on the first item,
 * ArrowDown on the first and ArrowUp on the last. Press, drag and release picks the item under the pointer: only `Menu.Trigger`
 * can arm that in Base UI 1.9, so a mouse press held for 200 ms or more clicks the regular menu item (not a checkbox or radio item, as in Base UI) its mouseup lands on.
 */
export function useMenuTrigger<M>(load?: () => Promise<M>, onOpenChange?: (open: boolean) => void) {
  const ref = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  // Told when the menu opens and when it closes or goes with its button, by the latest callback.
  const report = useRef(onOpenChange)
  report.current = onOpenChange
  useEffect(() => {
    if (!open) return
    report.current?.(true)
    return () => report.current?.(false)
  }, [open])
  const [highlight, setHighlight] = useState<Highlight>(null)
  const [at, setAt] = useState<MenuAt>()
  const [mod, setMod] = useState(() => load && moduleOf(load).value)
  // A mouse press has opened the menu: the click that follows it must not toggle again.
  const pressed = useRef(false)
  const gesture = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!open) gesture.current?.abort()
  }, [open])
  useEffect(() => () => gesture.current?.abort(), [])
  /** `asked`: the person opens it. A hover or a focus only fetches ahead, and fails without a word. */
  const fetchMod = (asked: boolean) => {
    if (load && !mod)
      moduleOf(load)
        .fetch()
        .then(setMod, (error) => {
          if (!asked) return
          setOpen(false)
          reportLoadFailed(error)
        })
  }
  const prefetch = () => fetchMod(false)
  const toggle = (next: Highlight) => {
    fetchMod(true)
    const asked = takeMenuAt()
    setAt(asked)
    // At the pointer no entry is marked, as in a menu of the browser.
    setHighlight(asked?.point ? null : next)
    setOpen((o) => !o)
  }
  const props = {
    ref,
    id,
    type: "button" as const,
    "aria-haspopup": "menu" as const,
    "aria-expanded": open,
    "aria-controls": open && (mod || !load) ? `${id}-menu` : undefined,
    "data-popup-open": open ? "" : undefined,
    onPointerEnter: prefetch,
    onFocus: prefetch,
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      pressed.current = e.pointerType === "mouse" && e.button === 0
      if (!pressed.current) return
      gesture.current?.abort()
      if (!open) {
        const ac = (gesture.current = new AbortController())
        const doc = e.currentTarget.ownerDocument
        const since = performance.now()
        // The gesture ends at the first mouseup, at any other press (a mouseup can be lost: release outside the window, ctrl-click on macOS),
        // when the menu closes and when the trigger unmounts; a stale listener would click the next item a second time.
        doc.addEventListener("pointerdown", () => ac.abort(), { capture: true, once: true, signal: ac.signal })
        doc.addEventListener(
          "mouseup",
          (up) => {
            ac.abort()
            const item = up.target instanceof Element && performance.now() - since >= PICK_AFTER ? up.target.closest<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') : null
            // A click event, not `item.click()`: Base UI treats a click without a pointer as a keyboard click and shows the focus ring.
            item?.dispatchEvent(new PointerEvent("click", { bubbles: true, cancelable: true, detail: 1, pointerType: "mouse", clientX: up.clientX, clientY: up.clientY }))
          },
          { once: true, signal: ac.signal },
        )
      }
      toggle(null)
    },
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      // `detail` is 0 for a click from the keyboard, which never follows a press.
      if (pressed.current && e.detail > 0) {
        pressed.current = false
        return
      }
      pressed.current = false
      toggle(e.detail === 0 ? "first" : null)
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
      e.preventDefault()
      fetchMod(true)
      setAt(undefined)
      setHighlight(e.key === "ArrowUp" ? "last" : "first")
      setOpen(true)
    },
  }
  return { mod, props, popup: { id: `${id}-menu`, open, onOpenChange: setOpen, trigger: ref, highlight, at } }
}

/**
 * For a menu with entries that put the focus somewhere themselves: until it has closed the menu holds the focus and takes it back to
 * its trigger. `onFocusEntry` keeps the move of the picked entry, `finalFocus` (of `MenuPopup`) then runs it. A move that returns
 * `false` moved nothing: the trigger takes the focus.
 */
export function useEntryFocus(trigger: RefObject<HTMLButtonElement | null>) {
  const entry = useRef<() => boolean>(undefined)
  const finalFocus = () => {
    const move = entry.current
    if (!move) return trigger.current
    entry.current = undefined
    // Asked while React takes the menu out, when it drops events, a click among them: the move runs right after.
    queueMicrotask(() => move() || trigger.current?.focus())
    return false
  }
  return { finalFocus, onFocusEntry: (move: () => boolean) => void (entry.current = move) }
}
