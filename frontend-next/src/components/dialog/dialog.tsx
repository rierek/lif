import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { cva } from "class-variance-authority"
import { useMemo, type ReactElement, type ReactNode, type Ref } from "react"

import "@/lib/keyboard-inset"
import { cn } from "@/lib/utils"

type DialogSize = "sm" | "md" | "lg" | "full"

type DialogLabels = {
  /** The accessible name of the close button. */
  close: string
}

const DEFAULT_LABELS: DialogLabels = { close: "Close" }

// Narrow screens: every size fills the viewport edge to edge, the safe areas, the on-screen keyboard and what the browser panned
// off the top in its padding. A centred
// dialog keeps as far from both edges as the deeper safe area (a phone in landscape). Where not even the header and the footer fit
// (the keyboard in landscape), the dialog scrolls as a whole.
const popupVariants = cva(
  [
    "fixed top-[calc(50%-var(--keyboard-inset,0px)/2+var(--keyboard-pan,0px)/2)] left-1/2 z-45 flex -translate-x-1/2 -translate-y-1/2 flex-col overflow-x-hidden overflow-y-auto rounded-lg border border-border bg-modal text-text outline-none",
    "max-sm:top-1/2 max-sm:h-dvh max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:border-0",
    "max-sm:pt-[max(env(safe-area-inset-top),var(--keyboard-pan,0px))] max-sm:pr-[env(safe-area-inset-right)] max-sm:pb-[max(env(safe-area-inset-bottom),var(--notices-cover,0px),var(--keyboard-inset,0px))] max-sm:pl-[env(safe-area-inset-left)]",
    "transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
  ],
  {
    variants: {
      size: {
        sm: "max-h-[calc(100dvh-var(--keyboard-inset,0px)-var(--keyboard-pan,0px)-2*max(1rem,env(safe-area-inset-top),env(safe-area-inset-bottom)))] w-[calc(100vw-2*max(1rem,env(safe-area-inset-left),env(safe-area-inset-right)))] max-w-sm",
        md: "max-h-[calc(100dvh-var(--keyboard-inset,0px)-var(--keyboard-pan,0px)-2*max(1rem,env(safe-area-inset-top),env(safe-area-inset-bottom)))] w-[calc(100vw-2*max(1rem,env(safe-area-inset-left),env(safe-area-inset-right)))] max-w-lg",
        lg: "max-h-[calc(100dvh-var(--keyboard-inset,0px)-var(--keyboard-pan,0px)-2*max(1rem,env(safe-area-inset-top),env(safe-area-inset-bottom)))] w-[calc(100vw-2*max(1rem,env(safe-area-inset-left),env(safe-area-inset-right)))] max-w-3xl",
        full: "h-[calc(100dvh-var(--keyboard-inset,0px)-var(--keyboard-pan,0px)-2*max(1rem,env(safe-area-inset-top),env(safe-area-inset-bottom)))] w-[calc(100vw-2*max(1rem,env(safe-area-inset-left),env(safe-area-inset-right)))]",
      },
    },
    defaultVariants: { size: "md" },
  },
)

type DialogProps = Omit<DialogPrimitive.Root.Props, "children" | "modal"> & {
  /** The element that opens the dialog, for example `<button>Open</button>`. Focus returns to it on close. Omit it to open the dialog from code with `open`. */
  trigger?: ReactElement
  /** The accessible name and the heading. Required. */
  title: ReactNode
  /** The accessible description. */
  description?: ReactNode
  /** Width of the dialog; `full` also fills the height. On a narrow screen every size fills the viewport. */
  size?: DialogSize
  /** Content below the body that stays in place, usually the buttons. */
  footer?: ReactNode
  /** A line about the state of what the dialog holds, at the start of the foot, so it shows without scrolling. */
  status?: ReactNode
  labels?: Partial<DialogLabels>
  className?: string
  /** Extra classes for the body, merged after its own, for example `p-0` for a preview that fills it. */
  bodyClassName?: string
  /** Ref to the scrolling body element, to restore `scrollTop` or move focus when the content switches views. */
  bodyRef?: Ref<HTMLDivElement>
  /** Content at the start of the header, before the title, for a back control the consumer owns. */
  headerStart?: ReactNode
  /** The element that gets focus on open (Base UI `initialFocus`). By default the first tabbable element. */
  initialFocus?: DialogPrimitive.Popup.Props["initialFocus"]
  /** The element that gets focus on close (Base UI `finalFocus`). By default the opener. */
  finalFocus?: DialogPrimitive.Popup.Props["finalFocus"]
  /** The body. It scrolls; the header and the footer stay in place. */
  children?: ReactNode
}

/**
 * A centred modal: scrim, header with title and close button, a scrolling body and an optional footer.
 * A dialog never opens a dialog: switch views inside one dialog instead.
 */
function Dialog({ trigger, title, description, size = "md", footer, status, labels: custom, className, bodyClassName, bodyRef, headerStart, initialFocus, finalFocus, children, ...root }: DialogProps) {
  const labels = useMemo<DialogLabels>(() => ({ ...DEFAULT_LABELS, ...custom }), [custom])
  return (
    <DialogPrimitive.Root {...root}>
      {trigger && <DialogPrimitive.Trigger render={trigger} />}
      <DialogPrimitive.Portal>
        {/* forceRender: Base UI drops the scrim of a dialog inside the React tree of a drawer. */}
        <DialogPrimitive.Backdrop forceRender className="fixed inset-0 z-45 min-h-dvh bg-scrim transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <DialogPrimitive.Popup className={cn(popupVariants({ size }), className)} initialFocus={initialFocus} finalFocus={finalFocus}>
          <header className="flex shrink-0 items-start gap-4 border-b border-border px-6 py-4">
            {headerStart}
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-base font-semibold">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-1 text-sm text-text-muted">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close
              aria-label={labels.close}
              className="-m-1 rounded-md p-1 text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </DialogPrimitive.Close>
          </header>
          <div
            ref={bodyRef}
            // A scrolling area needs a keyboard stop of its own when the content has none (axe: scrollable-region-focusable).
            tabIndex={0}
            className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring", bodyClassName)}
          >{children}</div>
          {footer && (
            <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border px-6 py-4">
              {status && (
                <div role="status" className="mr-auto self-center text-sm text-text-muted">
                  {status}
                </div>
              )}
              {footer}
            </footer>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export { Dialog }
export type { DialogLabels, DialogProps, DialogSize }
