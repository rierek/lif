import { useEffect, useRef, type ReactNode } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { cn } from '@/lib/utils';

export interface SideSheetProps {
  /** The sheet is shown; the host owns it and answers `onClose`. */
  open: boolean;
  /** Docked beside the page (desk): not modal, and a press outside (a click on a row of the list) does not close it. Else the modal edge sheet. */
  docked: boolean;
  /** The side column of a `SplitView` the docked sheet portals into. `null` while the column is not there. */
  dock: HTMLElement | null;
  /** The sheet takes the whole width of the SplitView. Only the docked sheet can: the edge sheet keeps its size and has no button for it. */
  expanded: boolean;
  /** Called by the Expand and Collapse buttons, and with `false` when the sheet closes. */
  onExpandedChange: (expanded: boolean) => void;
  /** Every user close asks through here (`button`: the Close button; `escape`; `dismiss`: outside press, swipe); the host sets `open`. */
  onClose: (how: 'button' | 'escape' | 'dismiss') => void;
  /** The sheet has left, after its exit animation. */
  onClosed: () => void;
  /** The heading; it takes the focus when the sheet opens (see `autoFocus`). */
  title: ReactNode;
  /** The heading takes the focus when the sheet opens. Default `true`; a sheet that opens beside the one the person works in leaves it. */
  autoFocus?: boolean;
  /** The heading takes the focus again when this changes while the sheet stays open (the sheet now shows another thing). */
  focusKey?: string;
  /** Above the lead: the way the person came (a path, the earlier steps of a stack). It stays with the head. */
  trail?: ReactNode;
  /** One line above the heading, beside the Expand and Close buttons (the type, priority and ID of an item). */
  lead?: ReactNode;
  /** What stays under the heading (an ID, the tags of an item). */
  meta?: ReactNode;
  /** The content under the heading; it scrolls while the heading stays. */
  children: ReactNode;
  /** The content takes the height left under the head and scrolls by itself (a `Form` with a foot). */
  fill?: boolean;
}

// Docked, the sheet takes the height of its column (`--dock-h`, set by the SplitView) instead of the FEK default of the window height
// less 2rem, which ignores the header above the column. Expanded, the readable width grows to hold a main and a side column (76rem).
const DOCKED = 'h-(--dock-h) max-h-(--dock-h) data-expanded:[--drawer-px:max(1rem,calc((100cqw-76rem)/2))]';
// On a phone the sheet rises from the bottom edge to just under the top bar, so the list stays in view above it.
// The height is of the room the viewport leaves: inside the safe areas and above the page notices.
const PHONE = 'h-[calc(100%-3rem)]';
// With `fill` the panel and the box around its content are columns, so the last part of the content can take the height left.
const FILL = 'flex flex-col *:flex *:min-h-0 *:flex-1 *:flex-col';
// The heading takes the focus by script; it shows the ring only for keyboard focus.
const HEADING = 'not-focus-visible:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/**
 * The modal sheet lies over the header of a phone, and a press there would only close it. A control marked `data-over-sheet` under the
 * point takes the press instead, so that it can be used on what the sheet shows.
 */
function pressUnder(event: Event): boolean {
  const { clientX, clientY } = 'changedTouches' in event ? (event as TouchEvent).changedTouches[0]! : (event as MouseEvent);
  const under = [...document.querySelectorAll<HTMLElement>('[data-over-sheet]')].find((element) => {
    const box = element.getBoundingClientRect();
    return clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
  });
  under?.click();
  return under !== undefined;
}

/** A panel of details at the side of the page: docked in a column beside the list (desk) or modal at the edge (phone). Docked, it can expand to the whole width. */
export function SideSheet({ open, docked, dock, expanded, onExpandedChange, onClose, onClosed, title, autoFocus = true, focusKey, trail, lead, meta, children, fill = false }: SideSheetProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A sheet that was beside the one in use and becomes the one in use (the steps right of it went), or that shows another thing, takes the focus.
  const last = useRef({ autoFocus, focusKey });
  useEffect(() => {
    if (autoFocus && (!last.current.autoFocus || last.current.focusKey !== focusKey)) heading.current?.focus();
    last.current = { autoFocus, focusKey };
  }, [autoFocus, focusKey]);
  return (
    <Drawer
      open={open}
      side={docked ? undefined : 'bottom'}
      modal={!docked}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
      disablePointerDismissal={docked}
      onOpenChange={(next, details) => {
        if (next) return;
        if (details.reason === 'outside-press' && pressUnder(details.event)) return details.cancel();
        onClose(details.reason === 'close-press' ? 'button' : details.reason === 'escape-key' ? 'escape' : 'dismiss');
      }}
      onOpenChangeComplete={(next) => !next && onClosed()}
    >
      {/* Modal or over the whole width it covers the list: keys do not reach behind it (`covered`). */}
      <DrawerContent data-sheet-covers={!docked || expanded ? '' : undefined} container={dock ?? undefined} className={cn(dock ? DOCKED : PHONE, fill && FILL)} initialFocus={autoFocus ? heading : false} finalFocus={false}>
        {/* The head is this sheet's own markup, not the FEK DrawerHeader: the DOM order is the visual order (the lead with its copy button, Expand,
            Close, the heading, the meta), so Tab goes the way the eye does. It stays at the top while the content scrolls. */}
        <div
          className={`sticky z-10 mb-4 border-b border-border bg-drawer py-3 ${
            dock ? '-top-4 -mx-(--drawer-px,1rem) -mt-4 px-(--drawer-px,1rem)' : '-top-6 -mx-(--drawer-px,1.5rem) -mt-6 px-(--drawer-px,1.5rem)'
          }`}
        >
          {trail && <div className="mb-2 max-h-[30dvh] overflow-y-auto">{trail}</div>}
          {/* Under a coarse pointer the 24 px buttons stand 20 px apart, so their 44 px hit areas do not overlap. */}
          <div className="flex items-start gap-x-2 pointer-coarse:gap-x-5">
            <div className="min-w-0 flex-1">{lead}</div>
            {docked && <Button appearance="ghost" size="small" icon={expanded ? Minimize2 : Maximize2} label={expanded ? 'Collapse' : 'Expand'} onClick={() => onExpandedChange(!expanded)} />}
            <DrawerClose render={<Button appearance="ghost" size="small" icon={X} label="Close" />} />
          </div>
          <DrawerTitle ref={heading} tabIndex={-1} data-sheet-title="" className={`mt-1 wrap-break-word ${HEADING}`}>
            {title}
          </DrawerTitle>
          {meta && <div className="mt-1">{meta}</div>}
        </div>
        {children}
      </DrawerContent>
    </Drawer>
  );
}
