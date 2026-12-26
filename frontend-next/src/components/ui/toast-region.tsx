import { useEffect, useRef } from 'react';

/** The id of the region, where every `Toast` places itself. */
export const MESSAGES_ID = 'messages';
/** The id of the area under it, where every `PageNotice` places itself. */
export const NOTICES_ID = 'notices';

/**
 * How many pixels at the foot of the window the notices cover, as a custom property of the document: the page, a drawer and a
 * full-screen dialog keep that much room, so nothing stays under a notice.
 */
const COVER = '--notices-cover';
/** The same for the messages, which pass: only what ends a page makes room for them. */
const SAID_COVER = '--messages-cover';

/**
 * Where messages appear: a live region (`role="status"`) fixed at the foot of the page, over its content, and under it the area of
 * the page notices, so that neither covers the other. The frame of the app holds them, mounted and empty from the start: a screen
 * reader announces text only in a region that was there before the text. They take no room and no clicks themselves. On a desktop
 * they keep the left edge of the column they stand in (the content, beside the navigation), whatever the width of that; on a phone
 * they span the width above the bottom bar.
 */
export function ToastRegion() {
  const notices = useRef<HTMLDivElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = notices.current!;
    const root = document.documentElement.style;
    let last = '';
    const from = ({ top, height }: DOMRect) => (height ? `${Math.ceil(window.innerHeight - top)}px` : '');
    const measure = () => {
      root.setProperty(SAID_COVER, from(messages.current!.getBoundingClientRect()));
      const covered = from(area.getBoundingClientRect());
      if (covered === last) return;
      last = covered;
      root.setProperty(COVER, covered);
      // A focused control scrolls clear of the notices too.
      root.scrollPaddingBottom = covered;
      // What measures its own height (a docked sheet, a board) does so on a resize of the window.
      dispatchEvent(new Event('resize'));
    };
    const sized = new ResizeObserver(measure);
    sized.observe(area);
    sized.observe(messages.current!);
    addEventListener('resize', measure);
    return () => {
      sized.disconnect();
      removeEventListener('resize', measure);
      root.removeProperty(COVER);
      root.removeProperty(SAID_COVER);
      root.scrollPaddingBottom = '';
    };
  }, []);
  // `aria-live` also keeps both heard while a modal sheet hides the rest of the page.
  return (
    <div className="pointer-events-none fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(5rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-50 flex flex-col md:right-auto md:bottom-[calc(1rem+env(safe-area-inset-bottom))] md:left-auto md:ml-4">
      <div ref={messages} id={MESSAGES_ID} role="status" aria-live="polite" />
      <div ref={notices} id={NOTICES_ID} aria-live="polite" className="flex flex-col gap-2 not-empty:mt-2" />
    </div>
  );
}
