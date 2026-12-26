import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useMenuTrigger } from '@/components/data-table/menu-trigger';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ColumnEntries } from './column-menu-popup';

// The menu loads on the first focus, hover or press of a head and shares the Base UI menu code with the table menus.
const loadPopup = () => import('./column-menu-popup');

/** How a column is sorted: the direction, and its place among several keys (`null`: the only one). */
export interface HeadSort {
  desc: boolean;
  rank: number | null;
}

/** The name of the head of a column with a sort and a filter. */
export const headName = (title: string, filtered: boolean, sort: HeadSort | null) =>
  `${title}, column menu${sort ? `, sorted ${sort.desc ? 'descending' : 'ascending'}${sort.rank === null ? '' : `, key ${sort.rank}`}` : ''}${filtered ? ', filtered' : ''}`;

export const SortArrow = ({ desc }: { desc: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden className="size-3 shrink-0 fill-none stroke-current stroke-2">
    <path d={desc ? 'M8 3v10M4 9l4 4 4-4' : 'M8 13V3M4 7l4-4 4 4'} />
  </svg>
);

export type ColumnMenuProps = Omit<ComponentProps<'button'>, 'aria-label' | 'children'> & {
  /** The accessible name: the column, what it holds or how it stands, and "column menu". */
  name: string;
  /** What the head shows before the mark. */
  children?: ReactNode;
  /** The column has a filter: the head shows a dot. */
  filtered?: boolean;
  /** The column is sorted: the arrow, with the place among several keys, takes the place of ⌄. */
  sorted?: HeadSort | null;
  /** `false`: no ⌄, for a head that is only a glyph. */
  chevron?: boolean;
  /** The entries of the menu, asked for while it is open. */
  entries: () => ColumnEntries;
  /** Told when the menu opens and when it closes. */
  onOpenChange?: (open: boolean) => void;
};

const Rank = ({ rank }: { rank: number | null }) =>
  // Generated content: the rank is in the button name, not in its visible text, which axe `label-content-name-mismatch` compares with the name.
  rank !== null && <span aria-hidden data-rank={rank} className="tabular-nums after:content-[attr(data-rank)]" />;

/** The head of a column that is only a glyph: the arrow of a sort takes its place, the dot of a filter sits on it. */
export function HeadGlyph({ glyph, filtered, sorted }: { glyph: ReactNode; filtered: boolean; sorted: HeadSort | null }) {
  return (
    <>
      <span aria-hidden className="relative inline-flex h-4 shrink-0 items-center">
        {sorted ? <SortArrow desc={sorted.desc} /> : glyph}
        {/* The dot takes no width: beside the glyph, with a sort key, it does not fit a narrow column. */}
        {filtered && <span data-filtered className="absolute -top-0.5 -right-1 size-1.5 shrink-0 rounded-full bg-brand" />}
      </span>
      {sorted && <Rank rank={sorted.rank} />}
    </>
  );
}

/** The head of a column as a button: its name, then ⌄. It opens the menu of the column. */
export function ColumnMenu({ name, children, filtered = false, sorted, chevron = true, entries, className, onOpenChange, ...props }: ColumnMenuProps) {
  const { mod, props: trigger, popup } = useMenuTrigger(loadPopup, onOpenChange);
  return (
    <>
      <Button
        {...props}
        {...trigger}
        onFocus={(event) => {
          trigger.onFocus();
          props.onFocus?.(event);
        }}
        size="small"
        label={name}
        // The name is for a screen reader; a tooltip would repeat what the head shows.
        title={props.title}
        className={cn('min-w-0 gap-1 rounded-sm data-popup-open:bg-inset', className)}
      >
        {children}
        {filtered && <span aria-hidden data-filtered className="size-1.5 shrink-0 rounded-full bg-brand" />}
        {sorted ? (
          <>
            <SortArrow desc={sorted.desc} />
            <Rank rank={sorted.rank} />
          </>
        ) : (
          chevron && <ChevronDown aria-hidden className="size-3 shrink-0 text-text-dim" />
        )}
      </Button>
      {mod && <mod.ColumnMenuPopup popup={popup} entries={entries} />}
    </>
  );
}
