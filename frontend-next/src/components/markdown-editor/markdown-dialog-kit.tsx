import { useEffect, type KeyboardEvent, type ReactNode, type RefObject } from "react"

/**
 * What the media dialog and the template dialog of the editor share: the classes of their controls, the key rule, the focus rule of an
 * opening, and the label helpers.
 */

export const FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
// A control that runs a write may be `aria-disabled` instead of `disabled`: a disabled button loses the focus, and the dialog takes it.
export const BUTTON = `inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-strong bg-transparent px-3 text-sm text-text hover:bg-inset disabled:cursor-default disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-60 ${FOCUS}`
export const PRIMARY = `${BUTTON} border-brand bg-brand text-brand-text hover:bg-brand`
export const DANGER = `${BUTTON} border-status-danger text-status-danger`
export const SMALL = `inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md border-0 bg-transparent px-2 text-xs text-text underline-offset-2 hover:bg-inset hover:underline disabled:cursor-default disabled:opacity-60 ${FOCUS}`
export const ERROR = "text-sm text-status-danger"

/** The keys of a dialog are the dialog's. Every key goes no further up the React tree, which the portal of the dialog does not cut. */
const keepKey = (event: KeyboardEvent) => event.stopPropagation()

/**
 * The one key rule of both dialogs. A dialog is in a portal, but a React event goes up the React tree: without this, a handler of the
 * host around the editor (`onKeyDown` of a form, a shortcut of a page) would read the keys of the list, the preview, the forms and the
 * footer. The wrapper draws no box. The Escape that closes the dialog is read by the dialog itself, below the wrapper.
 */
export function DialogKeys({ children }: { children: ReactNode }) {
  return (
    <div className="contents" onKeyDown={keepKey} onKeyUp={keepKey}>
      {children}
    </div>
  )
}

/**
 * Puts the focus on the first `[data-autofocus]` control of the dialog body until the focus is inside the dialog: a dialog that opens
 * from a menu entry opens while the menu closes, and the focus can stay on the entry. It looks for up to `frames` animation frames. Once
 * the body was on the page, it stops for good when the body is gone or off the page (the dialog closed or the editor went); it never
 * focuses a control that is off the page. Returns the stop.
 */
export function settleFocus(body: () => HTMLElement | null, frames = 20): () => void {
  let left = frames
  let id = 0
  let seen = false
  const step = () => {
    const root = body()
    if (!root?.isConnected) {
      // Not drawn yet on the first frames; gone once it was.
      if (!seen && --left > 0) id = requestAnimationFrame(step)
      return
    }
    seen = true
    const dialog = root.closest<HTMLElement>("[role=dialog]")
    const active = document.activeElement
    if (dialog?.contains(active) && active !== dialog) return
    const control = root.querySelector<HTMLElement>("[data-autofocus]")
    if (control?.isConnected) control.focus()
    if (--left > 0) id = requestAnimationFrame(step)
  }
  id = requestAnimationFrame(step)
  return () => cancelAnimationFrame(id)
}

export function useSettleFocus(body: RefObject<HTMLElement | null>): void {
  useEffect(() => settleFocus(() => body.current), [body])
}

const SAMPLES: readonly unknown[] = ["create", "update", "remove", "Name", 3, 1536]

/**
 * The texts of `labels` as one string, to compare two label objects by what they say: a host usually builds a new object on every render.
 * A text that is a function counts by what it returns for a sample of arguments (each write, a name, a count, a size).
 */
export function labelKey(labels?: object): string {
  return JSON.stringify(labels ?? {}, (_key, value: unknown) => {
    if (typeof value !== "function") return value
    return SAMPLES.map((sample) => {
      try {
        return value(sample, 7)
      } catch {
        return "function"
      }
    })
  })
}
