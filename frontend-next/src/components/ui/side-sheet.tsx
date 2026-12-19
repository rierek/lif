import { useRef, type ReactNode } from 'react';
import { Drawer, DrawerContent, DrawerHeader } from '@/components/ui/drawer';

export interface SideSheetProps {
  /** The sheet is shown; the host owns it and answers `onClose`. */
  open: boolean;
  /** Docked beside the page (desk): not modal, and a press outside (a click on a row of the list) does not close it. Else the modal edge sheet. */
  docked: boolean;
  /** The side column of a `SplitView` the docked sheet portals into. `null` while the column is not there. */
  dock: HTMLElement | null;
  /** The sheet takes the whole width (of the SplitView, or of the screen when modal). */
  expanded: boolean;
  /** Called by the Expand and Collapse buttons, and with `false` when the sheet closes. */
  onExpandedChange: (expanded: boolean) => void;
  /** Every user close (button, Escape, outside press, swipe) asks through here; the host sets `open`. */
  onClose: () => void;
  /** The sheet has left, after its exit animation. */
  onClosed: () => void;
  /** The heading; it takes the focus when the sheet opens. */
  title: ReactNode;
  /** One line above the heading, beside the Expand and Close buttons (the type, priority and ID of an item). */
  lead?: ReactNode;
  /** What stays under the heading (an ID, the tags of an item). */
  meta?: ReactNode;
  /** The content under the heading; it scrolls while the heading stays. */
  children: ReactNode;
}

// Docked, the sheet takes the height of its column (`--dock-h`, set by the SplitView) instead of the FEK default of the window height
// less 2rem, which ignores the header above the column. Expanded, the readable width grows to hold a main and a side column (76rem).
const DOCKED = 'h-(--dock-h) max-h-(--dock-h) data-expanded:[--drawer-px:max(1rem,calc((100cqw-76rem)/2))]';
// The heading takes the focus by script; it shows the ring only for keyboard focus.
const HEADING = 'not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const LABELS = { close: 'Close', fullscreen: 'Expand', exitFullscreen: 'Collapse' };
// With a lead line the FEK header (one wrapping flex row: title, buttons, then a full-width meta box) is reordered without a fork: the meta
// box dissolves (`contents`), the lead takes the first line before the buttons, the title and the meta wrap below them.
const WITH_LEAD = 'order-1 basis-full [&~div]:contents';

/** A panel of details at the side of the page: docked in a column beside the list (desk) or modal at the edge (phone). It can expand to the whole width. */
export function SideSheet({ open, docked, dock, expanded, onExpandedChange, onClose, onClosed, title, lead, meta, children }: SideSheetProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Drawer
      open={open}
      modal={!docked}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      disablePointerDismissal={docked}
      onOpenChange={(next) => !next && onClose()}
      onOpenChangeComplete={(next) => !next && onClosed()}
    >
      <DrawerContent container={dock ?? undefined} className={dock ? DOCKED : undefined} initialFocus={heading} finalFocus={false}>
        <DrawerHeader
          ref={heading}
          tabIndex={-1}
          labels={LABELS}
          meta={
            lead ? (
              <>
                <div className="-order-1 min-w-0 flex-1">{lead}</div>
                {meta && <div className="order-2 basis-full">{meta}</div>}
              </>
            ) : (
              meta
            )
          }
          className={lead ? `${HEADING} ${WITH_LEAD}` : HEADING}
        >
          {title}
        </DrawerHeader>
        {children}
      </DrawerContent>
    </Drawer>
  );
}
