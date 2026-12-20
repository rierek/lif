import { Checkbox as Primitive } from '@base-ui/react/checkbox';
import { Check, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

/** The box: a menu item that is checked draws the same box without an input (`DropdownMenuCheckboxItem`). */
export const CHECKBOX_BOX = 'grid size-4 shrink-0 place-items-center rounded-sm border border-border-strong bg-canvas text-text';
/** The box while it is checked or indeterminate. */
export const CHECKBOX_BOX_ON = 'border-text bg-inset';

type CheckboxProps = {
  /** Whether the box is checked. With `indeterminate` the box shows a dash instead. */
  checked: boolean;
  /** Some, not all, of a group are checked: the box shows a dash (an "All" box). A click then checks it. */
  indeterminate?: boolean;
  /** Called with the next value when the box is pressed. */
  onCheckedChange: (checked: boolean) => void;
  /** The box cannot be pressed and recedes. */
  disabled?: boolean;
  /** The name beside the box. A press on it counts as a press on the box. Without it, pass `label`. */
  children?: ReactNode;
  /** The accessible name when `children` is not text. */
  label?: string;
  /** The id of text that describes the box (a count); read after its name. */
  'aria-describedby'?: string;
} & { [data: `data-${string}`]: string | number | boolean | undefined };

/**
 * A box that is checked, unchecked or, for an "All" box, indeterminate. It is a native `<input type="checkbox">` under Base UI,
 * so the keys (Space) and the form behaviour come with it. FEK has no checkbox item; the look follows the table menus: a neutral wash
 * and a mark that is not colour (a check or a dash), with the brand colour kept for primary actions.
 */
export function Checkbox({ checked, indeterminate = false, onCheckedChange, disabled, children, label, 'aria-describedby': describedBy, ...data }: CheckboxProps) {
  return (
    <label className={cn('inline-flex min-h-(--control-height) cursor-pointer items-center gap-2 text-sm', disabled && 'cursor-default text-text-faint')}>
      <Primitive.Root
        {...data}
        checked={checked}
        indeterminate={indeterminate}
        disabled={disabled}
        aria-label={label}
        aria-describedby={describedBy}
        onCheckedChange={(next) => onCheckedChange(next)}
        className={cn(
          CHECKBOX_BOX,
          'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring data-checked:border-text data-checked:bg-inset data-indeterminate:border-text data-indeterminate:bg-inset'
        )}
      >
        <Primitive.Indicator className="grid place-items-center">
          <Icon glyph={indeterminate ? Minus : Check} size="small" />
        </Primitive.Indicator>
      </Primitive.Root>
      {children}
    </label>
  );
}
