/** The id of the region, where every `Toast` places itself. */
export const MESSAGES_ID = 'messages';

/**
 * Where messages appear: a live region (`role="status"`) fixed at the foot of the page, over its content. The frame of the app holds
 * the one region, mounted and empty from the start: a screen reader announces text only in a region that was there before the text. It
 * takes no room and no clicks itself. On a desktop it keeps the left edge of the column it stands in (the content, beside the
 * navigation), whatever the width of that; on
 * a phone it spans the width above the bottom bar.
 */
export function ToastRegion() {
  // `aria-live` also keeps the region heard while a modal sheet hides the rest of the page.
  return <div id={MESSAGES_ID} role="status" aria-live="polite" className="pointer-events-none fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-50 md:right-auto md:bottom-[calc(1rem+env(safe-area-inset-bottom))] md:left-auto md:ml-4" />;
}
