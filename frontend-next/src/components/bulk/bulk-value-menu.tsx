import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import type { Glyph } from '@/lib/glyphs';
import { previewText } from './bulk-model';

type BulkValueMenuProps = {
  /** The name of the field ("Status"): the button and the list. */
  label: string;
  /** The values in their order. */
  choices: readonly { value: string; glyph?: Glyph }[];
  /** How many items are checked. */
  total: number;
  /** How many of the checked items a value would change; a value that changes none cannot be picked. */
  changes: (value: string) => number;
  /** Why the field cannot change now: the button keeps the focus, opens nothing and names the reason. */
  disabled?: string | null;
  /** A pick; the menu closes. */
  onPick: (value: string) => void;
};

/** One field of the checked items as a button that opens the values to set; each value says how many items it changes and how many have it. */
export function BulkValueMenu({ label, choices, total, changes, disabled = null, onPick }: BulkValueMenuProps) {
  const [open, setOpen] = useState(false);
  const off = disabled !== null;
  // Off closes the list for good: it must not come back by itself when the writes are on again.
  if (open && off) setOpen(false);
  return (
    <DropdownMenu open={open} onOpenChange={(next) => setOpen(next && !off)}>
      <DropdownMenuTrigger
        render={
          <Button appearance="outline" size="small" title={disabled ?? undefined} aria-disabled={off || undefined}>
            {label}
            <Icon glyph={ChevronDown} size="small" />
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        {open &&
          choices.map(({ value, glyph }) => {
            const count = changes(value);
            return (
              <DropdownMenuItem key={value} glyph={glyph} detail={previewText(count, total)} disabled={count === 0 || undefined} onClick={() => onPick(value)}>
                {value}
              </DropdownMenuItem>
            );
          })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
