import { useEffect, useRef, type ReactNode } from 'react';

// The foot reaches the edges of the scroll box it sits in: the docked side sheet pads its content by 1rem, the edge sheet by 1.5rem.
const FOOT = {
  docked: '-bottom-4 -mx-(--drawer-px,1rem) -mb-4 px-(--drawer-px,1rem)',
  edge: '-bottom-6 -mx-(--drawer-px,1.5rem) -mb-6 px-(--drawer-px,1.5rem)'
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
  /** The buttons at the foot (Save, Cancel). They stay in view at the bottom of the scroll box while the fields scroll. */
  actions?: ReactNode;
  /** A line at the left of the foot, read out when it changes; the buttons wrap under it when both do not fit. */
  status?: ReactNode;
  /** What stands above the fields: a conflict banner, the message of a refused save. */
  message?: ReactNode;
  /** A new number brings the message into view and focuses it. */
  messageFocus?: number;
  /** Mod+S anywhere on the page while the form is there: the host saves. The save dialog of the browser never opens. */
  onSaveKey?: () => void;
  /** The scroll box the form sits in: the docked side sheet, or a sheet at the edge of the screen (a phone); sets how far the foot reaches out. */
  edge?: keyof typeof FOOT;
};

/** A form: its fields in one column with a fixed gap, and an optional foot of buttons that stays at the bottom of the scroll box. */
export function Form({ label, id, onSubmit, onEscape, children, actions, status, message, messageFocus, onSaveKey, edge = 'docked' }: FormProps) {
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
      if (!event.repeat) saveKey.current?.();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [takesSaveKey]);
  return (
    <form
      id={id}
      aria-label={label}
      className="grid gap-4"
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
      {message && (
        <div ref={above} tabIndex={-1} className="grid gap-4 rounded-md empty:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
          {message}
        </div>
      )}
      {children}
      {actions && (
        <div className={`sticky z-10 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-drawer py-3 ${FOOT[edge]}`}>
          {status && (
            <div role="status" className="mr-auto flex items-center gap-2">
              {status}
            </div>
          )}
          <div className="flex gap-2">{actions}</div>
        </div>
      )}
    </form>
  );
}
