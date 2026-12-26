import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ColumnEntries } from './column-menu-popup';

// The menu loads on the first focus, hover or press of a head and shares the Base UI menu code with the table menus.
const loadPopup = () => import('./column-menu-popup');

export type ColumnMenuProps = Omit<ComponentProps<'button'>, 'aria-label' | 'children'> & {
  /** The accessible name: the column, what it holds or how it stands, and "column menu". */
  name: string;
  /** What the head shows before the mark. */
  children?: ReactNode;
  /** What stands behind the name: ⌄ without a value, `null` for none (a head that is only a glyph), else what takes its place (a sort arrow). */
  mark?: ReactNode;
  /** The entries of the menu, asked for while it is open. */
  entries: () => ColumnEntries;
};

/** The head of a column as a button: its name, then ⌄. It opens the menu of the column. */
export function ColumnMenu({ name, children, mark, entries, className, ...props }: ColumnMenuProps) {
  const { mod, props: trigger, popup } = useMenuTrigger(loadPopup);
  return (
    <>
      <Button
        {...props}
        {...trigger}
        onFocus={(event) => {
          trigger.onFocus();
          props.onFocus?.(event);
        }}
        label={name}
        // The name is for a screen reader; a tooltip would repeat what the head shows.
        title={props.title}
        className={cn('min-w-0 gap-1 rounded-sm data-popup-open:bg-inset', className)}
      >
        {children}
        {mark === undefined ? <ChevronDown aria-hidden className="size-3 shrink-0 text-text-dim" /> : mark}
      </Button>
      {mod && <mod.ColumnMenuPopup popup={popup} entries={entries} />}
    </>
  );
}
