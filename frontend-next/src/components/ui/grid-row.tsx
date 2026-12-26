import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';

type Data = { [data: `data-${string}`]: string | number | boolean | undefined };

// Written out in full: Tailwind finds a class only as a whole string.
const TONE = { default: 'text-text', muted: 'text-text-muted', dim: 'text-text-dim', faint: 'text-text-faint' } as const;
// The x of the toggle centre of a level: where its guide line runs. `--indent` is the step of one level (the row sets it).
const guideX = (level: number) => `calc(0.5rem + ${level} * var(--indent) + 0.75rem)`;

/** The section lines of a tree row (`src/lib/roadmap.ts` marks them): where a line starts, runs through and ends. */
export interface RowGuides {
  /** This row opens a section with rows under it: a line starts below its toggle. */
  start: boolean;
  /** Levels whose section runs through this row. */
  through: readonly number[];
  /** Levels whose section ends with this row: the line stops at its middle with a short foot. */
  ends: readonly number[];
}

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
  /** The row a way led to ("Show in Roadmap"): the focus ring, whatever the input, beside the wash of `current`. */
  found?: boolean;
  /** The text colour: `dim` for done work, `muted` for a group, `faint` for the way to a match or a note. Default: text. */
  tone?: keyof typeof TONE;
  /** A list row that grows with its content: a cell wraps instead of being cut (`wrap`, `GridCellGroup`). */
  wrap?: boolean;
  /** The row below belongs to this one: no line between them. */
  joined?: boolean;
  /** A tree row that heads a top section: taller, on the group tone of the surface ladder under a hairline, set apart from the section above. */
  section?: boolean;
  /** Its place among its shown siblings (`aria-posinset`, `aria-setsize`) in a tree that does not show them all. */
  position?: { inset: number; size: number };
  /** The row is the tab stop of its grid (default). In a grid with a roving cursor, only the cursor row is. */
  tabbable?: boolean;
  /** Section lines from the tree model, in place of one plain line per level. */
  guides?: RowGuides;
  /** The row element, to move the focus to it. */
  rowRef?: Ref<HTMLDivElement>;
  /** The pointer or the focus has come to the row: what only such a row draws can be built. */
  onReach?: () => void;
  /** A click on the row, or Enter or Space on it. Keys and clicks on the toggle and an `ownsClicks` cell stay theirs. A row that opens nothing (the trash) leaves it out: no pointer, no hover wash. */
  onOpen?: () => void;
  /** The cells: `GridCell`s. */
  children: ReactNode;
} & Data;

/**
 * One row of a `grid` or `treegrid`: the row frame with its ARIA state, height, hover and current washes, indent, guide
 * lines and toggle, and Enter or Space to open. It knows no item; the cells hold the content.
 */
function GridRow({ level, expanded, onToggle, toggleLabel, current, found, tone = 'default', wrap, joined, section, position, tabbable = true, guides, rowRef, onReach, onOpen, children, ...data }: GridRowProps) {
  const tree = level !== undefined;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys on the toggle and the cells' controls belong to them.
    if (!onOpen || event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onOpen();
  };
  const lines = guides
    ? [
        ...guides.through.map((at) =>
          guides.ends.includes(at) ? (
            <span key={`e${at}`} aria-hidden className="pointer-events-none absolute top-0 h-1/2 w-px bg-hairline after:absolute after:bottom-0 after:left-0 after:h-px after:w-2 after:bg-hairline" style={{ left: guideX(at) }} />
          ) : (
            <span key={`t${at}`} aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-hairline" style={{ left: guideX(at) }} />
          )
        ),
        guides.start && <span key="s" aria-hidden className="pointer-events-none absolute top-[calc(50%+0.5rem)] bottom-0 w-px bg-hairline" style={{ left: guideX(level ?? 0) }} />
      ]
    : Array.from({ length: level ?? 0 }, (_, at) => <span key={at} aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-hairline" style={{ left: guideX(at) }} />);
  return (
    <div
      {...data}
      ref={rowRef}
      role="row"
      tabIndex={tabbable ? 0 : -1}
      aria-level={tree ? level + 1 : undefined}
      aria-expanded={onToggle ? Boolean(expanded) : undefined}
      aria-current={current ? 'true' : undefined}
      aria-posinset={position?.inset}
      aria-setsize={position?.size}
      data-level={level}
      data-section={section || undefined}
      data-tone={tone === 'default' ? undefined : tone}
      data-found={found || undefined}
      style={tree ? ({ '--depth': level } as CSSProperties) : undefined}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      onPointerEnter={onReach}
      onFocus={onReach}
      // Under an open menu no pointer reaches a row: its right click does.
      onContextMenu={onReach}
      className={cn(
        'group/row relative flex min-w-0 items-center gap-2 @max-xs:gap-1 overflow-hidden border-b border-hairline pr-3 @max-xs:pr-1 text-sm',
        // A hovered section row sits on tile, where faint text fails AA (lif-theme.css): it lifts faint text to dim.
        section
          ? 'h-[max(2.5rem,var(--row-height))] border-border bg-group not-first:mt-2 not-first:border-t hover:bg-tile data-[tone=faint]:hover:text-text-dim hover:[&_.text-text-faint]:text-text-dim'
          : wrap
          ? 'min-h-(--row-height) py-1'
          : 'h-(--row-height)',
        joined && 'border-b-0',
        onOpen && (section ? 'cursor-pointer' : 'cursor-pointer hover:bg-wash'),
        // Beside a drawer and on a phone the Roadmap is narrow: the levels then stand closer, so that a title keeps its room.
        tree ? '[--indent:1.5rem] @max-[24rem]:[--indent:0.75rem] @max-[18.5rem]:[--indent:0.5rem] pl-[calc(0.5rem+var(--depth)*var(--indent))]' : 'pl-3',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
        'data-found:outline-2 data-found:-outline-offset-2 data-found:outline-focus-ring',
        current && 'bg-wash-current hover:bg-wash-current',
        TONE[tone]
      )}
    >
      {lines}
      {tree && (
        <GridCell width="toggle">
          {onToggle && (
            <Button
              icon={ChevronRight}
              label={toggleLabel ?? (expanded ? 'Collapse' : 'Expand')}
              size="small"
              aria-expanded={Boolean(expanded)}
              // Not a tab stop, so Tab leaves the grid from the row. The arrow keys fold the row only in a TreeGrid whose owner
              // handles its keys with useTreeKeys (ItemRoadmap); elsewhere a tree folds by click.
              tabIndex={-1}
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

// The cell widths: one vocabulary for the rows and the header of a grid. Written out in full for Tailwind. Inside a TreeGrid
// (a container) the id, the status name, the percentage and on a phone the bar give way to the title as the grid gets narrower.
const WIDTH = {
  toggle: 'flex shrink-0 items-center size-6 justify-center',
  glyph: 'flex w-4 shrink-0 items-center',
  // The title cell: it takes the rest of the row and truncates; a tree shows level 0 bold and level 1 medium.
  fill: 'min-w-0 flex-1 truncate group-data-[level=0]/row:font-semibold group-data-[level=1]/row:font-medium',
  // Text that is never cut: it takes the rest of the row and runs on to more lines (a row with `wrap`).
  wrap: 'min-w-0 flex-1 wrap-anywhere',
  // The title inside a `GridCellGroup`: it keeps 8rem before the labels after it move to a line of their own; on a phone the
  // labels move as soon as they would cut it.
  lead: 'min-w-0 flex-[1_1_8rem] truncate @max-sm:flex-auto',
  // Small labels after the title ("empty", a count): they keep their width, the title truncates before them.
  chips: 'flex shrink-0 items-center gap-1',
  // The labels of a tree row ("all done"): they give way where the title needs the room.
  labels: 'flex shrink-0 items-center gap-1 @max-[38rem]:[[role=treegrid]_&]:hidden',
  // What stands after the title of a list row, on a phone on a line of its own (in a `GridCellGroup`).
  below: 'flex shrink-0 items-center @max-sm:basis-full',
  // In a tree grid the ID gives way below 42rem, where the progress cells need the room; in a flat list it stays down to 24rem.
  // Status and flag shrink to their glyph below 48rem, in a tree grid below 56rem: wider, its title would get under 200 px.
  // Below that a tree grid lets columns go so that a title two levels deep keeps 160 px, 135 px at the narrowest, on a phone too:
  // the progress bar with its percentage below 56rem, the ID below 45rem, the count below 28rem, Blocked below 23rem (`GridInstead`
  // then says what the column said). The status glyph stays, it is what people scan a tree for, and so does the row menu: touch
  // has no other way to it.
  // A longer ID loses the end of its prefix (`Text keepEnd`; the full ID is the cell's tooltip) and never reaches the status cell.
  // A head button reaches a little past its cell: the cell of the header row does not cut its ground.
  id: 'block shrink-0 w-24 truncate [&[role=columnheader]]:overflow-visible @max-[45rem]:[[role=treegrid]_&]:hidden @max-sm:hidden',
  status: 'flex shrink-0 items-center gap-2 w-28 text-xs text-text-muted group-data-[tone]/row:text-current @max-3xl:w-4 @max-3xl:[&_[data-slot=status-name]]:sr-only [[role=treegrid]_&]:@max-4xl:w-4 [[role=treegrid]_&]:@max-4xl:[&_[data-slot=status-name]]:sr-only md:@min-2xl:@max-4xl:[[role=treegrid]_&]:w-10',
  // One glyph under a word header ("Blocked"): the header sets the width; narrow, it shrinks to the glyph.
  flag: 'flex shrink-0 items-center w-20 text-xs text-text-muted @max-3xl:w-4 [[role=treegrid]_&]:@max-4xl:w-4 md:@min-2xl:@max-4xl:[[role=treegrid]_&]:w-10 @max-[23rem]:[[role=treegrid]_&]:hidden',
  meter: 'flex shrink-0 items-center w-16',
  bar: 'flex shrink-0 items-center w-35 @max-2xl:w-16 @max-md:hidden @max-4xl:[[role=treegrid]_&]:hidden',
  percent: 'flex shrink-0 items-center justify-end w-10 text-xs tabular-nums text-text-muted group-data-[tone]/row:text-current @max-xl:hidden @max-4xl:[[role=treegrid]_&]:hidden',
  count: 'flex shrink-0 items-center justify-end w-16 @max-xs:w-10 font-mono text-id tabular-nums text-text-muted group-data-[tone]/row:text-current @max-md:[[role=treegrid]_&]:hidden',
  // A list row with numbers: a short bar and the fraction before the ID, so that ID and status keep the columns of the
  // other lists; the title keeps the room, and on a phone the fraction stands alone.
  mini: 'flex shrink-0 items-center w-10 @min-2xl:w-16 @max-md:hidden',
  sum: 'flex shrink-0 items-center justify-end min-w-12 @max-xs:min-w-10 font-mono text-id tabular-nums text-text-muted group-data-[tone]/row:text-current',
  menu: 'flex shrink-0 items-center size-6 justify-center'
} as const;

type GridCellProps = {
  /**
   * The width: `toggle` and `menu` a 24 px box, `glyph` 1rem (an icon), `fill` the rest of the row, `id` 6rem (a longer ID truncates), `status` 7rem (a glyph and
   * its name), `flag` 5rem (one glyph under a word header with its marks; in a narrow tree with a header row both take 2.5rem between 42rem and 56rem, room for the glyph and ⌄ of the head), `chips` its content, `labels` the same for the badges after a title (a narrow tree grid leaves them out), `below` a note after a title that takes a line of its own on a phone, `wrap` the rest of the row on as many lines as it needs, `lead` a title that shares a `GridCellGroup`, `meter` 4rem, `bar` 8.75rem, `percent` 2.5rem, `count` 4rem, `mini` and `sum` the shorter bar and count of a list row.
   */
  width: keyof typeof WIDTH;
  /** A column header (`columnheader`) in the header row of a grid, not a cell (`gridcell`). */
  header?: boolean;
  /** The order of a sorted column header (`aria-sort`). */
  sort?: 'ascending' | 'descending';
  /** The cell holds controls (a menu): a click in it does not open the row. */
  ownsClicks?: boolean;
  /** The tooltip, for a cell that truncates. */
  title?: string;
  /**
   * The content is a link to this address. A plain click is the row's (it opens); a click with a modifier or another button is the
   * browser's (a new tab). The link is no tab stop: the row is, and Enter on it opens.
   */
  href?: string;
  /** Words a screen reader hears before the content, to name the row ("Move menu" before "waits for …"). */
  spoken?: string;
  /** The content; a cell may be empty, so every row has the same cells. */
  children?: ReactNode;
} & Data;

// Link actions in a cell of a row ("Show them", "New child") stand on the next line under the title on a phone: each is 44 px high
// to a finger, and its hit area stays inside that, so it covers no neighbour.
const ACTIONS = 'pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:after:inset-y-0';

/** One cell of a GridRow, by width. */
function GridCell({ width, header, sort, ownsClicks, title, href, spoken, children, ...data }: GridCellProps) {
  // The row opens on a plain click, which bubbles up from the link; the browser's own clicks stay out of the row.
  const follow = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) event.stopPropagation();
    else event.preventDefault();
  };
  return (
    <span {...data} role={header ? 'columnheader' : 'gridcell'} aria-sort={sort} title={title} className={ownsClicks && width === 'chips' ? `${WIDTH[width]} ${ACTIONS}` : WIDTH[width]} onClick={ownsClicks ? (event) => event.stopPropagation() : undefined}>
      {spoken && <span className="sr-only">{spoken} </span>}
      {href ? (
        <a href={href} tabIndex={-1} onClick={follow} className="hover:underline">
          {children}
        </a>
      ) : (
        children
      )}
    </span>
  );
}

// Shown only where a tree grid has let the column go: the same width as in `WIDTH`.
const INSTEAD = {
  id: 'hidden @max-[45rem]:[[role=treegrid]_&]:inline-flex',
  flag: 'hidden @max-[23rem]:[[role=treegrid]_&]:inline-flex'
} as const;

/** What a tree grid too narrow for the column `of` shows in its place: the mark before a title, the sort key in the head row. */
function GridInstead({ of, children }: { of: keyof typeof INSTEAD; children: ReactNode }) {
  return <span className={cn('items-center gap-1 align-text-bottom *:mr-1', INSTEAD[of])}>{children}</span>;
}

/** The title and the labels after it as one stretch of a row with `wrap`: the labels move below the title when they do not fit beside it. */
function GridCellGroup({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">{children}</div>;
}

export { GridCell, GridCellGroup, GridInstead, GridRow };
