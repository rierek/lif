import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

const BOX =
  'w-full min-w-0 rounded-md border border-border-strong bg-canvas px-3 text-sm text-text placeholder:text-text-muted aria-invalid:border-status-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:border-border aria-disabled:bg-inset aria-disabled:text-text-dim';

export type TextFieldProps = {
  /** The text in the box. */
  value: string;
  /** Called with the whole text on every change. */
  onValueChange: (value: string) => void;
  /** With a number of lines the box is a text area for text of several lines; without, one line. */
  rows?: number;
  /** A text area that starts with one line and grows with its text, to 12rem; Enter makes a new line. */
  grow?: boolean;
  /**
   * A text area for a long text: it grows with its text from 8rem to half the screen, and in a wide `DetailGrid` with `fill` it takes the
   * height of its column, at least 16rem.
   */
  fill?: boolean;
  /**
   * A text area that takes the height its flex column leaves, at least 8rem and at first that of `rows`.
   */
  stretch?: boolean;
  /** Takes no typing and no keyboard on a touch screen, and keeps its look: a text to read and to select. */
  readOnly?: boolean;
  /** The box took the focus. */
  onFocus?: () => void;
  /** The box lost the focus. */
  onBlur?: () => void;
  /** The id a `<label htmlFor>` names (FormField passes it). */
  id?: string;
  /** The name for a box without a visible label. */
  'aria-label'?: string;
  /** The id of a hint or reason that describes the box. */
  'aria-describedby'?: string;
  /** The value was refused: the box is framed in the danger colour. */
  'aria-invalid'?: boolean;
  /** Shown while the box is empty. */
  placeholder?: string;
  /** The box cannot change now: it keeps the focus and the text, takes no typing and says so (`aria-disabled`). */
  disabled?: boolean;
  /** The box takes the focus when it mounts, with its text selected, so typing replaces it. */
  autoFocus?: boolean;
  /** With `autoFocus`: the cursor goes behind the text and nothing is selected, for text the person typed. */
  caretAtEnd?: boolean;
};

/**
 * A box to type text into: a native `<input type="text">`, or with `rows` a `<textarea>`. It has the height of a control on one line
 * (`--control-height`, 44 px under a coarse pointer). A box that is off stays focusable and keeps its text (`readOnly` with
 * `aria-disabled`), so a focus inside it is not lost when a write pauses.
 */
export function TextField({ value, onValueChange, rows, grow = false, fill = false, stretch = false, readOnly = false, disabled = false, autoFocus = false, caretAtEnd = false, ...props }: TextFieldProps) {
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // A box opened on request starts with its text selected: the first key replaces it.
  useEffect(() => {
    if (autoFocus && !caretAtEnd) box.current?.select();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the box mounts
  useEffect(() => {
    if (autoFocus && caretAtEnd) box.current?.setSelectionRange(box.current.value.length, box.current.value.length);
  }, [caretAtEnd]); // eslint-disable-line react-hooks/exhaustive-deps -- when the text comes back
  const shared = { ...props, ref: box, value, readOnly: disabled || readOnly, 'aria-disabled': disabled || undefined, autoFocus };
  return rows || grow || fill || stretch ? (
    // Where the browser cannot size a box to its text, the lines of the text set the rows.
    <textarea
      {...shared}
      rows={rows ?? Math.min(8, value.split('\n').length)}
      onChange={(event) => onValueChange(event.target.value)}
      className={cn(
        BOX,
        'py-2',
        grow && 'field-sizing-content max-h-48 min-h-(--control-height) resize-y',
        fill && 'field-sizing-content max-h-[50dvh] min-h-32 @columns:max-h-none @columns:min-h-64 @columns:flex-1',
        stretch && 'min-h-32 grow resize-none'
      )}
    />
  ) : (
    <input {...shared} type="text" onChange={(event) => onValueChange(event.target.value)} className={cn(BOX, 'h-(--control-height)')} />
  );
}
