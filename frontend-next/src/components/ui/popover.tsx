import { Popover as Primitive } from '@base-ui/react/popover';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Icon } from './icon';
import { MENU_HEADING, MENU_ROW, MENU_SURFACE } from './menu-surface';
import { Text } from './text';

type PopoverProps = {
  /** The text of the button, and the name of the panel. */
  label: string;
  /** Why the panel cannot open now: the button keeps the focus, opens nothing and names the reason (tooltip and description). */
  disabled?: string | null;
  /** The panel holds rows that each open something of their own (`FieldTrigger` takes the look of a menu row in it). */
  rows?: boolean;
  /** What the panel holds; `close` shuts it, for a pick that ends the job. */
  children: (close: () => void) => ReactNode;
};

const InRows = createContext(false);

/** Which side what a `FieldTrigger` opens stands on: beside the list it is a row of, else under its button. */
export const useFieldSide = () => (useContext(InRows) ? 'left' : 'bottom');

/** The button that opens one field's menu or panel: a quiet toolbar button, or a menu row in a `rows` panel. */
export function FieldTrigger({ children, arrow = true, ...props }: Omit<ComponentProps<'button'>, 'className'> & { children: ReactNode; arrow?: boolean }) {
  const row = useContext(InRows);
  return (
    <Button size={row ? 'default' : 'small'} className={row ? cn(MENU_ROW, 'justify-between') : undefined} {...props}>
      {children}
      {arrow && <Icon glyph={row ? ChevronRight : ChevronDown} size="small" />}
    </Button>
  );
}

/**
 * A panel under a button, for a search field and its rows, where a menu cannot hold a field. Enter, Space or a click open it and the
 * focus goes to the first control; Escape or a press outside closes it and gives the focus back to the button.
 */
export function Popover({ label, disabled = null, rows = false, children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const side = useFieldSide();
  const off = disabled !== null;
  // Off closes the panel for good: it must not come back by itself when the button is on again.
  if (open && off) setOpen(false);
  return (
    <Primitive.Root open={open} onOpenChange={(next) => setOpen(next && !off)}>
      <Primitive.Trigger
        render={
          <FieldTrigger title={disabled ?? undefined} aria-disabled={off || undefined}>
            {label}
          </FieldTrigger>
        }
      />
      <Primitive.Portal>
        <Primitive.Positioner side={side} align="start" sideOffset={4} className="z-50">
          <Primitive.Popup aria-label={label} className={cn('grid max-h-(--available-height) max-w-[calc(100vw-1rem)] overflow-y-auto', rows ? 'w-48' : 'w-80 gap-1', MENU_SURFACE)}>
            <InRows value={rows}>{children(() => setOpen(false))}</InRows>
          </Primitive.Popup>
        </Primitive.Positioner>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/** The name of a group of controls or rows in a panel. */
export function PopoverHeading({ children }: { children: string }) {
  return <span className={MENU_HEADING}>{children}</span>;
}

/** Rows that may be many: about eight show, the others scroll. */
export function PopoverList({ children }: { children: ReactNode }) {
  // Rows keep their own height (a long title wraps): a grid with a height limit would squeeze them over each other.
  return <div className="grid max-h-[calc(8*var(--control-height))] auto-rows-max overflow-y-auto">{children}</div>;
}

/** One action of a panel, on the look of a menu row: its name and, at the end, a short note. */
export function PopoverRow({ children, detail, onClick }: { children: ReactNode; detail?: string | number; onClick: () => void }) {
  return (
    <Button appearance="ghost" className={cn(MENU_ROW, 'justify-start py-1 text-text')} onClick={onClick}>
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
      {detail !== undefined && <Text variant="meta">{detail}</Text>}
    </Button>
  );
}
