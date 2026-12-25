import { useRef, useState } from "react"
import { reportLoaded, reportLoadFailed } from "@/components/ui/load-failed"

/** A popup module by its loader: loaded once, and a failed load can be tried again. */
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
 * A trigger for a popup that loads on first use: the Base UI popover code is imported on the trigger's first hover, focus or press,
 * not with the first paint. `load` is a module-level `() => import("./my-popup")`; `mod` is that module once it is there.
 * The trigger is a plain button; a press toggles `open` at once, and the popup shows when its module has arrived.
 */
export function usePopupTrigger<M>(load: () => Promise<M>) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [mod, setMod] = useState(() => moduleOf(load).value)
  /** `asked`: the person opens it. A hover or a focus only fetches ahead, and fails without a word. */
  const fetchMod = (asked: boolean) => {
    if (!mod)
      moduleOf(load)
        .fetch()
        .then(setMod, (error) => {
          if (!asked) return
          setOpen(false)
          reportLoadFailed(error)
        })
  }
  const prefetch = () => fetchMod(false)
  const props = {
    ref,
    type: "button" as const,
    "aria-haspopup": "dialog" as const,
    "aria-expanded": open,
    "data-popup-open": open ? "" : undefined,
    onPointerEnter: prefetch,
    onFocus: prefetch,
    onClick: () => {
      fetchMod(true)
      setOpen((o) => !o)
    },
  }
  return { mod, props, popup: { open, onOpenChange: setOpen, trigger: ref } }
}
