import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Glyph } from '@/lib/glyphs';
import { Button } from './button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from './dropdown-menu';
import { Icon } from './icon';

/** One value the menu offers: what is stored, its name, and an optional glyph. */
export interface ValueChoice {
  value: string;
  label: string;
  glyph?: Glyph;
}

type ValueMenuProps = {
  /** The name of the field ("Status"): the button is named "<field>: <value>", the list "<field>". */
  field: string;
  /** The value now; a value the list does not offer (an archive status) checks no entry. */
  value: string;
  /** The values in their order. */
  choices: readonly ValueChoice[];
  /** What the button shows for the value (a StatusLabel, a TypeGlyph and its name). */
  children: ReactNode;
  /** `ghost` with `small` fits a head line; `outline` fits a form. */
  appearance?: 'ghost' | 'outline';
  /** Why the field cannot change now: the button keeps the focus, opens nothing and names the reason (tooltip and description). */
  disabled?: string | null;
  /** A pick of another value; the menu closes. */
  onPick: (value: string) => void;
};

/**
 * One value of a field as a button that opens the list of its values, the current one checked. Enter, Space or the down arrow open it,
 * the arrow keys move, Enter picks, Escape closes the list and gives the focus back to the button.
 */
export function ValueMenu({ field, value, choices, children, appearance = 'ghost', disabled = null, onPick }: ValueMenuProps) {
  const [open, setOpen] = useState(false);
  const name = choices.find((choice) => choice.value === value)?.label ?? value;
  const off = disabled !== null;
  // Off closes the list for good: it must not come back by itself when the field is on again.
  if (open && off) setOpen(false);
  return (
    <DropdownMenu open={open} onOpenChange={(next) => setOpen(next && !off)}>
      <DropdownMenuTrigger
        render={
          <Button
            appearance={appearance}
            size={appearance === 'ghost' ? 'small' : 'default'}
            label={`${field}: ${name}`}
            title={disabled ?? `${field}: ${name}`}
            aria-disabled={off || undefined}
            data-field={field}
          >
            {children}
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          label={field}
          value={value}
          onValueChange={(next) => {
            setOpen(false);
            if (next !== value) onPick(next);
          }}
        >
          {choices.map((choice) => (
            <DropdownMenuRadioItem key={choice.value} value={choice.value} glyph={choice.glyph}>
              {choice.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
