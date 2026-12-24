import type { ReactNode } from 'react';

type ToastRegionProps = {
  /** The messages (`Toast`) of the page; none most of the time. */
  children?: ReactNode;
  /** A state the screen shows elsewhere, said here without being seen (the number of checked rows). */
  announce?: string;
};

/**
 * Where a page's messages appear: a live region (`role="status"`) fixed at the foot of the page, over its content. The page keeps it
 * mounted and empty from the start: a screen reader announces text only in a region that was there before the text. It takes no room
 * and no clicks itself. On a desktop it keeps the left edge it has in the page, whatever the width of the navigation; on a phone it
 * spans the width above the bottom bar.
 */
export function ToastRegion({ children, announce }: ToastRegionProps) {
  return (
    // `aria-live` also keeps the region heard while a dialog hides the rest of the page.
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-20 z-50 md:inset-x-auto md:bottom-4">
      {announce && <span className="sr-only">{announce}</span>}
      {children}
    </div>
  );
}
