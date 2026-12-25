import { Popover } from '@base-ui/react/popover';
import type { ReactNode, RefObject } from 'react';
import { MENU_SURFACE } from '@/components/ui/menu-surface';
import { cn } from '@/lib/utils';

export interface SavedViewFlyoutProps {
  /** Whether the panel shows. */
  open: boolean;
  /** Escape, a press outside, or a click on a link in the panel. */
  onOpenChange: (open: boolean) => void;
  /** The button the panel stands beside; it gets the focus back. */
  anchor: RefObject<HTMLElement | null>;
  /** The list of the views. */
  children: ReactNode;
}

/** The panel beside the closed sidebar that holds the views with their names. It loads with the first press of its button. */
export function SavedViewFlyout({ open, onOpenChange, anchor, children }: SavedViewFlyoutProps) {
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        // A press on the button is its own toggle, not a press outside.
        if (!next && anchor.current?.contains(details.event.target as Node)) return;
        onOpenChange(next);
      }}
    >
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} side="right" align="start" sideOffset={8} className="z-50">
          <Popover.Popup
            aria-label="Views"
            finalFocus={anchor}
            onClick={(event) => (event.target as Element).closest('a') && onOpenChange(false)}
            className={cn('max-h-(--available-height) w-72 max-w-[calc(100vw-5rem)] overflow-y-auto', MENU_SURFACE)}
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
