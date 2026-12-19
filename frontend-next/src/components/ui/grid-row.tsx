import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';

type Data = { [data: `data-${string}`]: string | number | boolean | undefined };

type GridRowProps = {
  /**
   * Nesting level in a tree: 0 for a top row; each level indents by one toggle width and adds one guide line. Leave it
   * out for a row of a list: no indent, no toggle cell, no `aria-level`.
   */
  level?: number;
  /** Whether the children show. Meaningful with `onToggle`. */
  expanded?: boolean;
  /** Tree rows: adds the expand toggle. Leave it out for a leaf: the row then keeps the toggle cell empty. */
  onToggle?: () => void;
  /** The name and tooltip of the toggle (`Collapse <title>`). Needed with `onToggle`. */
  toggleLabel?: string;
  /** Marks the row as the one open beside the list: the current wash. */
  current?: boolean;
  /** Recedes the row by colour (`text-text-dim`), for done or context rows. */
  dim?: boolean;
  /** A click on the row, or Enter or Space on it. Keys and clicks on the toggle and an `ownsClicks` cell stay theirs. */
  onOpen: () => void;
  /** The cells: `GridCell`s. */
  children: ReactNode;
} & Data;

/**
 * One row of a `grid` or `treegrid`: the row frame with its ARIA state, height, hover and current washes, indent, guide
 * lines and toggle, and Enter or Space to open. It knows no item; the cells hold the content.
 */
function GridRow({ level, expanded, onToggle, toggleLabel, current, dim, onOpen, children, ...data }: GridRowProps) {
  const tree = level !== undefined;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys on the toggle and the cells' controls belong to them.
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <div
      {...data}
      role="row"
      tabIndex={0}
      aria-level={tree ? level + 1 : undefined}
      aria-expanded={onToggle ? Boolean(expanded) : undefined}
      aria-current={current ? 'true' : undefined}
      data-level={level}
      style={tree ? ({ '--depth': level } as CSSProperties) : undefined}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className={cn(
        'group/row relative flex h-(--row-height) cursor-pointer items-center gap-2 border-b border-hairline pr-3 text-sm',
        tree ? 'pl-[calc(0.5rem+var(--depth)*1.5rem)]' : 'pl-3',
        'hover:bg-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
        current && 'bg-wash-current hover:bg-wash-current',
        dim ? 'text-text-dim' : 'text-text'
      )}
    >
      {Array.from({ length: level ?? 0 }, (_, guide) => (
        <span
          key={guide}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px bg-hairline"
          style={{ left: `calc(0.5rem + ${guide} * 1.5rem + 0.75rem)` }}
        />
      ))}
      {tree && (
        <GridCell width="toggle">
          {onToggle && (
            <Button
              icon={ChevronRight}
              label={toggleLabel ?? (expanded ? 'Collapse' : 'Expand')}
              size="small"
              aria-expanded={Boolean(expanded)}
              className="[&_svg]:transition-transform aria-expanded:[&_svg]:rotate-90"
              onClick={(event) => {
                event.stopPropagation();
                onToggle();
              }}
            />
          )}
        </GridCell>
      )}
      {children}
    </div>
  );
}

// The cell widths: one vocabulary for the rows and, later, the header of a grid. Written out in full for Tailwind.
const WIDTH = {
  toggle: 'flex shrink-0 items-center size-6 justify-center',
  glyph: 'flex shrink-0 items-center',
  // The title cell: it takes the rest of the row and truncates; a tree shows level 0 bold and level 1 medium.
  fill: 'min-w-0 flex-1 truncate group-data-[level=0]/row:font-semibold group-data-[level=1]/row:font-medium',
  id: 'flex shrink-0 items-center w-24',
  meter: 'flex shrink-0 items-center w-16',
  menu: 'flex shrink-0 items-center size-6 justify-center'
} as const;

type GridCellProps = {
  /** The width: `toggle` and `menu` a 24 px box, `glyph` its content, `fill` the rest of the row, `id` 6rem, `meter` 4rem. */
  width: keyof typeof WIDTH;
  /** The cell holds controls (a menu): a click in it does not open the row. */
  ownsClicks?: boolean;
  /** The tooltip, for a cell that truncates. */
  title?: string;
  /** The content; a cell may be empty, so every row has the same cells. */
  children?: ReactNode;
} & Data;

/** One cell of a GridRow, by width. */
function GridCell({ width, ownsClicks, title, children, ...data }: GridCellProps) {
  return (
    <span {...data} role="gridcell" title={title} className={WIDTH[width]} onClick={ownsClicks ? (event) => event.stopPropagation() : undefined}>
      {children}
    </span>
  );
}

export { GridCell, GridRow };
