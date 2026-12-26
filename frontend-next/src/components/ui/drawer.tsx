import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { cva } from "class-variance-authority"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"

import "@/lib/keyboard-inset"
import "@/lib/tap-slop"
import { cn } from "@/lib/utils"

type Side = "right" | "left" | "top" | "bottom"

// A field with its own Escape: a text input, a textarea, a select or an editable region (also one inside it).
const isTextField = (target: EventTarget | null | undefined) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.closest("textarea, select, input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset])") !== null)

// The side an edge panel slides in from, and the direction that swipes it away.
const swipeDirections = { right: "right", left: "left", top: "up", bottom: "down" } as const

const SideContext = createContext<Side>("right")

// Expanded: the panel spans its room (the container, or the screen for an edge panel) and the content keeps a readable width of 64rem in
// the middle. `--drawer-px` is the side inset that the panel and its header share; `cqw` is the width of the viewport element, which
// is a size container while the panel is expanded, so a docked panel measures its container and an edge panel the screen.
const EXPANDED_INSET = "[container-type:inline-size]"
// Written out in full: Tailwind finds a class only as a whole string.
const EXPANDED_DOCKED = "max-w-none [--drawer-px:max(1rem,calc((100cqw-64rem)/2))] px-(--drawer-px)"
const EXPANDED_EDGE = "w-full max-w-none [--drawer-px:max(1.5rem,calc((100cqw-64rem)/2))] px-(--drawer-px)"

type ExpandContextValue = { expanded: boolean; setExpanded: (expanded: boolean) => void; docked: React.RefObject<boolean> }
const ExpandContext = createContext<ExpandContextValue | null>(null)
/** Whether the panel around the reader is docked: the header takes its inset from it. */
const DockedContext = createContext(false)

// z-40: above a sticky header of the app (z-30), below a dialog that opens from inside a drawer (z-45) and the menus
// and tooltips that open from inside either (z-50).
const viewportVariants = cva("fixed inset-0 z-40 flex pt-[max(env(safe-area-inset-top),var(--keyboard-pan,0px))] pr-[env(safe-area-inset-right)] pb-[max(env(safe-area-inset-bottom),var(--notices-cover,0px),var(--keyboard-inset,0px))] pl-[env(safe-area-inset-left)] in-data-keyboard-short:pb-[max(env(safe-area-inset-bottom),var(--notices-cover,0px),calc(var(--keyboard-inset,0px)-var(--keyboard-bar,0px)))]", {
  variants: {
    side: {
      right: "items-stretch justify-end",
      left: "items-stretch justify-start",
      top: "items-start justify-stretch",
      bottom: "items-end justify-stretch",
    },
  },
  defaultVariants: { side: "right" },
})

const popupVariants = cva(
  [
    "box-border overflow-y-auto overscroll-contain bg-drawer p-6 text-text outline-none",
    "transition-transform duration-300 ease-out",
    // A short window under the keyboard: the accessory bar may lie over the foot of the panel, so the end scrolls past it.
    "in-data-keyboard-short:pb-[calc(1.5rem+var(--keyboard-bar,0px))] in-data-keyboard-short:scroll-pb-(--keyboard-bar)",
    "data-ending-style:duration-200",
  ],
  {
    variants: {
      side: {
        right:
          "h-full w-80 max-w-[calc(100vw-3rem)] border-l border-border [transform:translateX(var(--drawer-swipe-movement-x))] data-ending-style:translate-x-full data-starting-style:translate-x-full",
        left: "h-full w-80 max-w-[calc(100vw-3rem)] border-r border-border [transform:translateX(var(--drawer-swipe-movement-x))] data-ending-style:-translate-x-full data-starting-style:-translate-x-full",
        top: "max-h-[calc(100dvh-3rem)] w-full border-b border-border [transform:translateY(var(--drawer-swipe-movement-y))] data-ending-style:-translate-y-full data-starting-style:-translate-y-full",
        bottom:
          "max-h-[calc(100dvh-3rem)] in-data-keyboard-short:max-h-full w-full border-t border-border [transform:translateY(var(--drawer-swipe-movement-y))] data-ending-style:translate-y-full data-starting-style:translate-y-full",
      },
    },
    defaultVariants: { side: "right" },
  },
)

type DrawerProps = Omit<DrawerPrimitive.Root.Props, "swipeDirection"> & {
  side?: Side
  /** Whether the panel is expanded to the full room of its container (or the screen). Controlled; pair it with `onExpandedChange`. */
  expanded?: boolean
  /** Called with the next state when the expand control of a `DrawerHeader` is used, and with `false` when the drawer closes while expanded. */
  onExpandedChange?: (expanded: boolean) => void
}

/**
 * The root. `side` picks the edge the panel slides in from and the direction that swipes it away. `expanded` and `onExpandedChange` follow
 * the pattern of `open` and `onOpenChange`: the host may own the state or leave it to the drawer. A closing drawer ends the expanded state:
 * the host gets `onExpandedChange(false)` as soon as `onOpenChange(false)` ran, and the drawer's own state ends once the panel has left.
 * Keep the `Drawer` mounted and drive `open`; a host that removes it instead gets neither callback after the removal.
 */
function Drawer({
  side = "right",
  expanded: expandedProp,
  onExpandedChange,
  onOpenChange,
  onOpenChangeComplete,
  ...props
}: DrawerProps) {
  const [own, setOwn] = useState(false)
  const expanded = expandedProp ?? own
  const setExpanded = useCallback(
    (next: boolean) => {
      if (expandedProp === undefined) setOwn(next)
      onExpandedChange?.(next)
    },
    [expandedProp, onExpandedChange],
  )
  const docked = useRef(false)
  const value = useMemo(() => ({ expanded, setExpanded, docked }), [expanded, setExpanded])
  return (
    <SideContext.Provider value={side}>
      <ExpandContext.Provider value={value}>
        <DrawerPrimitive.Root
          swipeDirection={swipeDirections[side]}
          onOpenChange={(open, details) => {
            // A docked panel sits beside a page that has its own fields and keys: Escape in a text field, or one that a control
            // already handled, is not the drawer's. Base UI stops the event after a cancel; the page may still want to see it.
            const event = details.event
            if (!open && docked.current && details.reason === "escape-key" && (event?.defaultPrevented || isTextField(event?.target))) {
              details.cancel()
              details.allowPropagation()
              return
            }
            onOpenChange?.(open, details)
            if (!open && !details.isCanceled && expanded) onExpandedChange?.(false)
          }}
          onOpenChangeComplete={(open) => {
            // The state of the drawer itself ends only after the exit animation, so an edge panel does not shrink while it slides out.
            if (!open && expanded) setExpanded(false)
            onOpenChangeComplete?.(open)
          }}
          {...props}
        />
      </ExpandContext.Provider>
    </SideContext.Provider>
  )
}

/** The element that opens the drawer. Unstyled: pass `render={<YourButton />}` or a `className`. */
function DrawerTrigger(props: DrawerPrimitive.Trigger.Props) {
  return <DrawerPrimitive.Trigger {...props} />
}

/** An element that closes the drawer. Unstyled, like the trigger. */
function DrawerClose(props: DrawerPrimitive.Close.Props) {
  return <DrawerPrimitive.Close {...props} />
}

/**
 * A non-modal popup is surrounded by focus guards: aria-hidden spans with `tabindex="0"` that Base UI uses to move focus. A docked panel sits
 * in the document order, so Tab needs no help, and the guards would be stops that no one can see. They are taken out of the tab order for as
 * long as the panel is docked in `container`, also those that Base UI adds later.
 */
function useSkipFocusGuards(container: HTMLElement | null | undefined) {
  useEffect(() => {
    // The outside guards sit beside the portal node, in the parent of the container.
    const root = container?.parentElement ?? container
    if (!root) return
    // Only a guard that is not yet out of the order is touched, so the change of its own attribute does not start the observer again.
    const skip = () =>
      root.querySelectorAll("[data-base-ui-focus-guard]").forEach((guard) => {
        if (guard.getAttribute("tabindex") !== "-1") guard.setAttribute("tabindex", "-1")
      })
    skip()
    const observer = new MutationObserver(skip)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["tabindex"] })
    return () => observer.disconnect()
  }, [container])
}

type DrawerContentProps = DrawerPrimitive.Popup.Props & {
  /**
   * Docks the panel in this element instead of the screen edge: it fills the width of the element, has no scrim and sticks to the top
   * while the page scrolls. Use it with `modal={false}` for a panel that stays beside the page content. Render the content only when
   * the element exists: a `null` container would put the panel in `<body>`.
   */
  container?: HTMLElement | null
  /** The width of a docked panel, a CSS length, at most the width of the `container`. Without it the panel fills the `container`. Edge panels ignore it. */
  width?: string
}

/** The scrim, the panel and its content in a portal. Put a `DrawerTitle` inside, or a `DrawerHeader` for a title with the expand and close controls. */
function DrawerContent({ className, children, container, width, ...props }: DrawerContentProps) {
  const side = useContext(SideContext)
  const expand = useContext(ExpandContext)
  const expanded = expand?.expanded ?? false
  const docked = Boolean(container)
  useSkipFocusGuards(container)
  useEffect(() => {
    if (!expand) return
    expand.docked.current = docked
    return () => {
      expand.docked.current = false
    }
  }, [expand, docked])
  if (container) {
    return (
      <DrawerPrimitive.Portal container={container}>
        <DrawerPrimitive.Viewport className={cn("sticky top-4", expanded && EXPANDED_INSET)} style={{ width: expanded ? "100%" : width, maxWidth: "100%" }}>
          <DrawerPrimitive.Popup
            data-expanded={expanded || undefined}
            data-tap-slop=""
            className={cn(
              "box-border max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-md border border-border bg-drawer p-4 text-text outline-none",
              expanded && EXPANDED_DOCKED,
              className,
            )}
            {...props}
          >
            <DrawerPrimitive.Content>
              <DockedContext.Provider value>{children}</DockedContext.Provider>
            </DrawerPrimitive.Content>
          </DrawerPrimitive.Popup>
        </DrawerPrimitive.Viewport>
      </DrawerPrimitive.Portal>
    )
  }
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop className="fixed inset-0 z-40 min-h-dvh bg-scrim opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-300 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0" />
      <DrawerPrimitive.Viewport className={cn(viewportVariants({ side }), expanded && EXPANDED_INSET)}>
        <DrawerPrimitive.Popup
          data-expanded={expanded || undefined}
          data-tap-slop=""
          className={cn(popupVariants({ side }), expanded && EXPANDED_EDGE, className)}
          {...props}
        >
          <DrawerPrimitive.Content>{children}</DrawerPrimitive.Content>
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  )
}

/** The accessible name of the drawer. Required. */
function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
  return <DrawerPrimitive.Title className={cn("text-base font-semibold", className)} {...props} />
}

const HEADER_BUTTON =
  "-m-1 rounded-md p-1 text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"

type DrawerHeaderLabels = { close: string; fullscreen: string; exitFullscreen: string }

const icon = { "aria-hidden": true, viewBox: "0 0 16 16", width: 16, height: 16, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" } as const

/**
 * The head of a drawer: the title, an expand control and the close button in one row. It stays at the top while the content scrolls and sits
 * in the padding of the panel, so the first field never touches the edge. The expand control shows for a docked panel and for one from the
 * left or right edge, not for one from the top or bottom. `labels` names both buttons; the item has no text of its own. `meta` is one
 * quiet line under the row (an id, a status); it stays with the header while the content scrolls.
 */
function DrawerHeader({ labels, meta, className, ...props }: DrawerPrimitive.Title.Props & { labels: DrawerHeaderLabels; meta?: React.ReactNode }) {
  const side = useContext(SideContext)
  const docked = useContext(DockedContext)
  const expand = useContext(ExpandContext)
  const canExpand = expand !== null && (docked || side === "left" || side === "right")
  const expanded = expand?.expanded ?? false
  return (
    <div
      className={cn(
        "sticky z-10 mb-4 flex flex-wrap items-start justify-between gap-x-2 gap-y-1 border-b border-border bg-drawer py-3",
        docked ? "-top-4 -mx-(--drawer-px,1rem) -mt-4 px-(--drawer-px,1rem)" : "-top-6 -mx-(--drawer-px,1.5rem) -mt-6 px-(--drawer-px,1.5rem)",
      )}
    >
      <DrawerTitle className={cn("min-w-0 flex-1 wrap-break-word", className)} {...props} />
      {canExpand && (
        <button
          type="button"
          aria-label={expanded ? labels.exitFullscreen : labels.fullscreen}
          className={HEADER_BUTTON}
          onClick={() => expand.setExpanded(!expanded)}
        >
          <svg {...icon}>
            <path d={expanded ? "M14 6h-4V2M2 10h4v4M10 6l4-4M6 10l-4 4" : "M10 2h4v4M6 14H2v-4M14 2l-5 5M2 14l5-5"} />
          </svg>
        </button>
      )}
      <DrawerPrimitive.Close aria-label={labels.close} className={HEADER_BUTTON}>
        <svg {...icon}>
          <path d="M3 3l10 10M13 3L3 13" />
        </svg>
      </DrawerPrimitive.Close>
      {meta != null && <div className="basis-full">{meta}</div>}
    </div>
  )
}

/** The accessible description of the drawer. */
function DrawerDescription({ className, ...props }: DrawerPrimitive.Description.Props) {
  return <DrawerPrimitive.Description className={cn("mt-1 text-sm text-text-muted", className)} {...props} />
}

export { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger }
export type { DrawerContentProps, DrawerHeaderLabels, DrawerProps, Side as DrawerSide }
