import type { KeyboardEvent, ReactNode } from 'react';
import { GridCell } from './grid-row';

/** One column of the header row: its name and the width of the cells under it. */
export interface TreeGridColumn {
  label: string;
  /** The name is for assistive technology only (a column that shares the visible header before it). */
  hidden?: boolean;
  width: 'fill' | 'id' | 'status' | 'flag' | 'bar' | 'percent' | 'count';
}

type TreeGridProps = {
  /** The accessible name of the grid. */
  label: string;
  /** The header row; the toggle, glyph and menu cells of the rows get a header of their width, named for assistive technology only. Leave it out for a flat list: a `grid` without a header row. */
  columns?: readonly TreeGridColumn[];
  /** The rows in order: GridRows with a `level` in a tree, without one in a flat list. */
  children: ReactNode;
  /** The keys of the rows (`useTreeKeys`). */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  /** What a list without columns belongs to, as `data-of`. */
  of?: string;
};

/**
 * A tree of rows in aligned columns (`role="treegrid"`): a sticky header row, then the rows. It is a container, so the
 * id, the status name and the percentage of its cells give way to the title as it gets narrower, whatever the window. Without `columns`
 * it is a flat list of rows (`role="grid"`, no header row), such as the children of an item.
 */
export function TreeGrid({ label, of, columns, children, onKeyDown }: TreeGridProps) {
  if (!columns) {
    return (
      <div role="grid" aria-label={label} data-of={of} className="@container">
        <div role="rowgroup">{children}</div>
      </div>
    );
  }
  return (
    <div role="treegrid" aria-label={label} className="@container">
      <div role="rowgroup" className="sticky top-0 z-[1] bg-canvas max-md:sr-only">
        <div role="row" className="flex h-8 items-center gap-2 border-b border-border pr-3 pl-2 text-xs font-medium tracking-wide text-text-faint uppercase @max-xs:gap-1 @max-xs:pr-1">
          <GridCell width="toggle" header>
            <span className="sr-only">Fold</span>
          </GridCell>
          <GridCell width="glyph" header>
            <span className="sr-only">Type</span>
          </GridCell>
          {columns.map((column, index) => (
            <GridCell key={index} width={column.width} header>
              {/* A narrow status or flag cell is one glyph wide: its word would be cut, so only a screen reader hears it. */}
              <span className={column.hidden ? 'sr-only' : column.width === 'status' || column.width === 'flag' ? 'truncate @max-3xl:sr-only' : 'truncate'}>{column.label}</span>
            </GridCell>
          ))}
          <GridCell width="menu" header>
            <span className="sr-only">Actions</span>
          </GridCell>
        </div>
      </div>
      <div role="rowgroup" onKeyDown={onKeyDown}>
        {children}
      </div>
    </div>
  );
}
