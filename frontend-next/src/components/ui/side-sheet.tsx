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
  /** One quiet line under the heading (an ID, a status). */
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

/** A panel of details at the side of the page: docked in a column beside the list (desk) or modal at the edge (phone). It can expand to the whole width. */
export function SideSheet({ open, docked, dock, expanded, onExpandedChange, onClose, onClosed, title, meta, children }: SideSheetProps) {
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
        <DrawerHeader ref={heading} tabIndex={-1} labels={LABELS} meta={meta} className={HEADING}>
          {title}
        </DrawerHeader>
        {children}
      </DrawerContent>
    </Drawer>
  );
}
