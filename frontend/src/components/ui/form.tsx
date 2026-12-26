import { useEffect, useRef, type ReactNode } from 'react';
import { dialogOpen } from '@/lib/use-shortcuts';

// With a foot, the fields scroll in a box that ends above it, and both reach the edges of the sheet around them: the docked side sheet
// pads its content by 1rem, the edge sheet by 1.5rem.
const BLEED = {
  docked: { side: '-mx-(--drawer-px,1rem) px-(--drawer-px,1rem)', bottom: '-mb-4' },
  edge: { side: '-mx-(--drawer-px,1.5rem) px-(--drawer-px,1.5rem)', bottom: '-mb-6' }
} as const;

type FormProps = {
  /** The accessible name of the form ("Edit item"). */
  label: string;
  /** The id a submit button outside the form names with `form` (the footer of a dialog). */
  id?: string;
  /** Enter in a one-line field, or a submit button: the host saves. */
  onSubmit: () => void;
  /** The fields, one below the other. */
  children: ReactNode;
  /** Escape inside the form (also in a text field, where the drawer does not take it): the host cancels. A popup of the form handles its own. */
  onEscape?: () => void;
  /**
   * The buttons at the foot (Save, Cancel). With them the fields scroll in a box of their own that ends above the foot, so nothing typed
   * lies under it. The parent is a column that gives the form its height (`SideSheet` with `fill`); without that the form is as tall as its fields.
   */
  actions?: ReactNode;
  /** A line at the left of the foot, read out when it changes; the buttons wrap under it when both do not fit. */
  status?: ReactNode;
  /** What stands above the fields: a conflict banner, the message of a refused save. */
  message?: ReactNode;
  /** A new number brings the message into view and focuses it. */
  messageFocus?: number;
  /**
   * A line above the fields about what the submit before did, read out when it changes. Pass `null` while there is nothing to say: the
   * region has to be there before it has text.
   */
  notice?: ReactNode;
  /** Mod+S anywhere on the page while the form is there: the host saves. The save dialog of the browser never opens. */
  onSaveKey?: () => void;
  /** The sheet the form sits in: the docked side sheet, or a sheet at the edge of the screen (a phone); sets how far the fields and the foot reach out. */
  edge?: keyof typeof BLEED;
};

/** A form: its fields in one column with a fixed gap, and an optional foot of buttons under the box the fields scroll in. */
export function Form({ label, id, onSubmit, onEscape, children, actions, status, message, messageFocus, notice, onSaveKey, edge = 'docked' }: FormProps) {
  const above = useRef<HTMLDivElement>(null);
  const focused = useRef(messageFocus);
  useEffect(() => {
    if (focused.current === messageFocus) return;
    focused.current = messageFocus;
    above.current?.scrollIntoView({ block: 'center' });
    above.current?.focus({ preventScroll: true });
  }, [messageFocus]);
  const saveKey = useRef(onSaveKey);
  saveKey.current = onSaveKey;
  const takesSaveKey = onSaveKey !== undefined;
  useEffect(() => {
    if (!takesSaveKey) return;
    // On the window: also from the head of the drawer and from a portalled menu of the form.
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 's' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      // Not while a question is open over the form.
      if (!event.repeat && !dialogOpen()) saveKey.current?.();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [takesSaveKey]);
  const fields = (
    <>
      {message && (
        <div ref={above} tabIndex={-1} className="grid gap-4 rounded-md empty:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
          {message}
        </div>
      )}
      {notice !== undefined && (
        // Without a place in the column while it is empty.
        <div aria-live="polite" aria-atomic="true" className={notice ? 'wrap-anywhere' : 'sr-only'}>
          {notice}
        </div>
      )}
      {children}
    </>
  );
  return (
    <form
      id={id}
      aria-label={label}
      data-save-key={takesSaveKey || undefined}
      className={actions ? 'flex min-h-0 flex-1 flex-col' : 'grid gap-4'}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      onKeyDown={(event) => {
        // A key in a portalled popup (a menu of the form) bubbles here through React, not through the DOM: that one is the popup's.
        if (event.key !== 'Escape' || !onEscape || !event.currentTarget.contains(event.target as Node)) return;
        event.stopPropagation();
        onEscape();
      }}
    >
      {actions ? (
        <>
          {/* The box reaches into the padding of the sheet, so the focus rings of the fields stay whole. */}
          <div className={`-mt-4 min-h-32 flex-1 overflow-y-auto py-4 ${BLEED[edge].side}`}>
            <div className="grid gap-4">{fields}</div>
          </div>
          <div className={`flex flex-wrap items-center justify-end gap-2 border-t border-border py-3 ${BLEED[edge].side} ${BLEED[edge].bottom}`}>
            {status && (
              <div role="status" className="mr-auto flex items-center gap-2">
                {status}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
          </div>
        </>
      ) : (
        fields
      )}
    </form>
  );
}
