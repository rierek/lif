import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { cva } from "class-variance-authority"
import { createContext, useContext, useEffect } from "react"

import { cn } from "@/lib/utils"

type Side = "right" | "left" | "top" | "bottom"

// The side an edge panel slides in from, and the direction that swipes it away.
const swipeDirections = { right: "right", left: "left", top: "up", bottom: "down" } as const

const SideContext = createContext<Side>("right")

const viewportVariants = cva("fixed inset-0 flex", {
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
          "max-h-[calc(100dvh-3rem)] w-full border-t border-border [transform:translateY(var(--drawer-swipe-movement-y))] data-ending-style:translate-y-full data-starting-style:translate-y-full",
      },
    },
    defaultVariants: { side: "right" },
  },
)

type DrawerProps = Omit<DrawerPrimitive.Root.Props, "swipeDirection"> & { side?: Side }

/** The root. `side` picks the edge the panel slides in from and the direction that swipes it away. */
function Drawer({ side = "right", ...props }: DrawerProps) {
  return (
    <SideContext.Provider value={side}>
      <DrawerPrimitive.Root swipeDirection={swipeDirections[side]} {...props} />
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
}

/** The scrim, the panel and its content in a portal. Put a `DrawerTitle` inside. */
function DrawerContent({ className, children, container, ...props }: DrawerContentProps) {
  const side = useContext(SideContext)
  useSkipFocusGuards(container)
  if (container) {
    return (
      <DrawerPrimitive.Portal container={container}>
        <DrawerPrimitive.Viewport className="sticky top-4">
          <DrawerPrimitive.Popup
            className={cn("box-border max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-md border border-border bg-drawer p-4 text-text outline-none", className)}
            {...props}
          >
            <DrawerPrimitive.Content>{children}</DrawerPrimitive.Content>
          </DrawerPrimitive.Popup>
        </DrawerPrimitive.Viewport>
      </DrawerPrimitive.Portal>
    )
  }
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop className="fixed inset-0 min-h-dvh bg-scrim opacity-[calc(1-var(--drawer-swipe-progress))] transition-opacity duration-300 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0" />
      <DrawerPrimitive.Viewport className={viewportVariants({ side })}>
        <DrawerPrimitive.Popup className={cn(popupVariants({ side }), className)} {...props}>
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

/** The accessible description of the drawer. */
function DrawerDescription({ className, ...props }: DrawerPrimitive.Description.Props) {
  return <DrawerPrimitive.Description className={cn("mt-1 text-sm text-text-muted", className)} {...props} />
}

export { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger }
export type { DrawerContentProps, DrawerProps, Side as DrawerSide }
