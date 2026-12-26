import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { ColumnMenu, HeadMark, type ColumnMenuProps } from '@/components/column-menu/column-menu';
import { cn } from '@/lib/utils';
import type { Glyph } from '@/lib/glyphs';
import { GridCell, GridInstead } from './grid-row';
import { Icon } from './icon';

/** One column of the header row: its name and the width of the cells under it. */
export interface TreeGridColumn {
  label: string;
  /** The name is for assistive technology only (a column that shares the visible header before it). */
  hidden?: boolean;
  width: 'fill' | 'id' | 'status' | 'flag' | 'bar' | 'percent' | 'count';
  /** Stands for the name where a narrow window cuts a `status` or `flag` column to one glyph, before the ⌄ of its menu. */
  glyph?: Glyph;
  /** The column has a menu: its name is the button, with ⌄. `id` marks the button (`data-column-head`). Not on a phone, which has no header row. */
  menu?: Pick<ColumnMenuProps, 'name' | 'filtered' | 'sorted' | 'entries' | 'onOpenChange'> & { id: string };
}

/** A column header: its name, as the button of the column menu where there is one. `gone`: sorted columns a narrow tree lets go. */
function Head({ label, hidden, width, menu, glyph, gone }: TreeGridColumn & { gone?: readonly TreeGridColumn[] }) {
  // A narrow status or flag cell is one glyph wide: its word would be cut, so only a screen reader hears it.
  const word = <span className={hidden ? 'sr-only' : width === 'status' || width === 'flag' ? 'truncate @max-4xl:sr-only' : 'truncate'}>{label}</span>;
  if (!menu) {
    return (
      <GridCell width={width} header>
        {word}
      </GridCell>
    );
  }
  const { id, ...button } = menu;
  const { sorted } = button;
  return (
    <GridCell width={width} header sort={sorted && (sorted.rank ?? 1) === 1 ? (sorted.desc ? 'descending' : 'ascending') : undefined}>
      {/* A phone hides the header row from sight; a button there would take a focus nobody sees. */}
      <span className="md:hidden">{label}</span>
      <ColumnMenu
        {...button}
        data-column-head={id}
        title={glyph && label}
        // In a narrow tree the marks go on the glyph, as in the narrow List (the button's own stay for the wide one). A tree too
        // narrow for glyph and ⌄ keeps the glyph alone, in a 24 px target over its 16 px cell.
        className={cn(
          'font-semibold',
          glyph && '@max-2xl:w-6 @max-2xl:max-w-none @max-2xl:justify-center @max-2xl:[&>[data-mark]]:hidden @max-4xl:[&>[data-mark]_[data-filtered]]:hidden @max-4xl:[&>[data-rank]]:hidden',
          glyph && sorted && '@max-4xl:[&>[data-mark]]:hidden',
          // The button reaches 4 px into the gap on both sides, and its parts stand close: "Blocked" with its marks fits its 5rem.
          '-mx-1 h-6 pointer-coarse:h-(--control-height) max-w-[calc(100%+0.5rem)] justify-start gap-0.5 px-1 hover:text-text max-md:hidden',
          // "Blocked" as one of several sort keys, with its arrow and number, needs those last pixels to be read in full.
          width === 'flag' && sorted?.rank && 'px-0.5',
          // Narrow and sorted, its icon, arrow and number reach into the gaps beside its cell.
          width === 'flag' && sorted && '@max-4xl:max-w-none @max-4xl:gap-0 @max-4xl:px-0 @max-2xl:w-auto'
        )}
      >
        {glyph && (
          <span className="inline-flex items-center gap-0.5 @4xl:hidden">
            {/* A flag column has no word and no value that names it: its icon stays beside the arrow of a sort. */}
            {width === 'flag' && sorted && <Icon glyph={glyph} size="small" />}
            <HeadMark glyph={<Icon glyph={glyph} size="small" />} filtered={button.filtered ?? false} sorted={sorted ?? null} />
          </span>
        )}
        {word}
      </ColumnMenu>
      {/* A sort key whose column is gone is named here: else the order looks unexplained, "2" without "1". Two of them fit the narrowest
          tree only with the glyph for Blocked, the one the narrow head of its column shows. */}
      {gone?.map((column) => {
        const by = column.menu!.sorted!;
        return (
          <GridInstead key={column.width} of={column.width as 'id' | 'flag'}>
            <span className="ml-2 inline-flex items-center gap-0.5 max-md:hidden">
              {gone.length > 1 && column.glyph ? (
                <>
                  <Icon glyph={column.glyph} size="small" />
                  <span className="sr-only">{column.label}</span>
                </>
              ) : (
                column.label
              )}
              <HeadMark glyph={null} filtered={false} sorted={by} />
              <span className="sr-only">
                , sorted {by.desc ? 'descending' : 'ascending'}
                {by.rank !== null && `, key ${by.rank}`}
              </span>
            </span>
          </GridInstead>
        );
      })}
    </GridCell>
  );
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
  /** The tree with its header row, for a caller that moves the focus among the heads. */
  ref?: Ref<HTMLDivElement>;
};

/**
 * A tree of rows in aligned columns (`role="treegrid"`): a sticky header row, then the rows. It is a container, so the
 * id, the status name and the percentage of its cells give way to the title as it gets narrower, whatever the window. Without `columns`
 * it is a flat list of rows (`role="grid"`, no header row), such as the children of an item.
 */
export function TreeGrid({ label, of, columns, children, onKeyDown, ref }: TreeGridProps) {
  if (!columns) {
    return (
      <div role="grid" aria-label={label} data-of={of} className="@container">
        <div role="rowgroup">{children}</div>
      </div>
    );
  }
  return (
    <div ref={ref} role="treegrid" aria-label={label} className="@container">
      <div role="rowgroup" className="sticky top-0 z-[1] bg-canvas max-md:sr-only">
        <div role="row" className="flex h-8 pointer-coarse:h-(--control-height) items-center gap-2 border-b border-border pr-3 pl-2 text-xs font-semibold text-text-muted @max-xs:gap-1 @max-xs:pr-1">
          <GridCell width="toggle" header>
            <span className="sr-only">Fold</span>
          </GridCell>
          <GridCell width="glyph" header>
            <span className="sr-only">Type</span>
          </GridCell>
          {columns.map((column, index) => (
            <Head key={index} {...column} gone={column.width === 'fill' ? columns.filter((other) => other.menu?.sorted && (other.width === 'id' || other.width === 'flag')) : undefined} />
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
