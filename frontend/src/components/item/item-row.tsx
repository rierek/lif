import { useState, type Ref } from 'react';
import type { ItemRowFragment } from '@/graphql/generated';
import type { Glyph } from '@/lib/glyphs';
import { idTailStart } from '@/lib/split-id';
import { useWorkflow } from '@/lib/workflow';
import { Badge } from '@/components/ui/badge';
import { GridCell, GridCellGroup, GridInstead, GridRow, type RowGuides } from '@/components/ui/grid-row';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { BlockedMark, useBlockedMark } from './blocked-glyph';
import { ItemMenu, type ItemActions } from './item-menu';
import { StatusLabel } from './status-label';
import { TypeGlyph } from './type-glyph';

/** A small label after the title. One with an `icon` shrinks to it in a narrow grid, so the title keeps its room. */
export type RowChip = string | { label: string; icon: Glyph };

interface ItemRowProps {
  /** The item to show: its ID, title, type and status. */
  row: Pick<ItemRowFragment, 'id' | 'title' | 'type' | 'status'>;
  /**
   * Nesting level in a tree: 0 for a top row; each level indents by one toggle width and adds one guide line. Leave it
   * out for a row of a list: no indent, no toggle space, no `aria-level`.
   */
  level?: number;
  /**
   * The numbers of the core for a container (`useProgress`): a total of 0 shows a dash. A leaf has none and shows no bar. A
   * list row has the cells only when this is given: `null` keeps their room until the numbers come.
   */
  progress?: { completed: number; total: number; percent: number } | null;
  /** In a tree: the progress cells (bar, percentage, done of all) show. Without them the row has none, and the grid has no such columns. */
  showProgress?: boolean;
  /** Small labels after the title ("all done"). */
  chips?: readonly RowChip[];
  /** A list row whose labels move below the title when they do not fit beside it; the row then grows. */
  wrap?: boolean;
  /** The next row belongs to this item (what it waits for): no line between them. */
  joined?: boolean;
  /** Whether the children show. Meaningful with `onToggle`. */
  expanded?: boolean;
  /** Tree rows: adds the expand toggle. Leave it out for a leaf: the row then reserves the toggle space and shows nothing in it. */
  onToggle?: () => void;
  /** Marks the row as the one open in the preview. */
  current?: boolean;
  /** The row a way led to: the focus ring whatever the input. */
  found?: boolean;
  /** Shown as the way to a match of a filter, not as a match: it recedes further. */
  context?: boolean;
  /** The connection is lost and this is the last content: the row recedes. */
  stale?: boolean;
  /** A top row of a tree that heads a section (a release line). */
  section?: boolean;
  /** Its place among its shown siblings, in a tree that does not show them all. */
  position?: { inset: number; size: number };
  /** The row is the tab stop of its grid (default); in a grid with a roving cursor only the cursor row is. */
  tabbable?: boolean;
  /** Section lines from the tree model. */
  guides?: RowGuides;
  /** The row element, to move the focus to it. */
  rowRef?: Ref<HTMLDivElement>;
  /** The actions of the item (`itemActions`); the row shows its kebab menu when there is one. */
  actions?: ItemActions;
  /** The menu button shows only on a hovered, focused or open row, and always on touch; where a pointer hovers it is built then. */
  quietMenu?: boolean;
  /** The address of the item: its title is a link, so a click with a modifier or the middle button opens it in a new tab. A plain click is the row's. */
  href?: string;
  /** Called with the item ID when the row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
}

/**
 * One item as a row of a list or a tree grid: type, title, ID, status with its name, the blocked glyph, for a container its progress (bar,
 * percentage, done of all), and its menu; in a tree also the toggle and the guide lines (GridRow). Render it inside
 * `role="grid"` or `role="treegrid"`. The whole row opens the preview. A list row (no `level`) shows progress cells only with `progress`,
 * with a short bar before the ID and without the percentage, and no menu cell without actions.
 */
export function ItemRow({ row, level, progress, showProgress = true, chips = [], wrap, joined, expanded, onToggle, current, found, context, stale, section, position, tabbable, guides, rowRef, actions = [], quietMenu, href, onOpen }: ItemRowProps) {
  const workflow = useWorkflow();
  // A builder always yields actions; it runs when the menu opens.
  const hasMenu = typeof actions === 'function' || actions.length > 0;
  // A quiet tree can hold thousands of rows. Their buttons made drawing it a third slower (beans-zdrg), so where a pointer hovers, a
  // row builds its own once the pointer or the focus reaches it. Nothing hovers on touch: there every row has it from the start.
  const [reached, setReached] = useState(false);
  const built = !quietMenu || tabbable !== false || current || reached || matchMedia('(hover: none)').matches;
  const status = workflow.status(row.status);
  const dim = status.archive || context === true || stale === true;
  const bar = progress && progress.total > 0 ? progress : undefined;
  const tree = level !== undefined;
  // One subscription for both places of the mark: the Blocked column, and before the title where a tree has let that column go.
  const blocked = useBlockedMark(row.id);
  const barOf = bar && <ProgressBar done={bar.completed} total={bar.total} label="Work done" dim={dim} />;
  const counted = bar ? `${bar.completed} of ${bar.total} items done, archived ones included` : progress ? 'No items yet' : undefined;
  const fraction = bar ? `${bar.completed}/${bar.total}` : progress && '–';
  const group = wrap === true && chips.length > 0;
  const title = (
    <GridCell width={group ? 'lead' : 'fill'} title={row.title} href={href}>
      {/* Where a tree has no room for the Blocked column, its mark stands before the title, as in the List beside the drawer. */}
      {tree && blocked && (
        <GridInstead of="flag">
          <BlockedMark label={blocked} dim={dim} />
        </GridInstead>
      )}
      {row.title}
    </GridCell>
  );
  const labels = chips.length > 0 && (
    <GridCell width="labels">
      {chips.map((chip) => {
        const { label, icon } = typeof chip === 'string' ? { label: chip, icon: undefined } : chip;
        return (
          <Badge key={label} appearance="outline" icon={icon}>
            {label}
          </Badge>
        );
      })}
    </GridCell>
  );
  return (
    <GridRow
      level={level}
      expanded={expanded}
      onToggle={onToggle}
      toggleLabel={`${expanded ? 'Collapse' : 'Expand'} ${row.title}`}
      current={current}
      found={found}
      wrap={wrap}
      joined={joined}
      tone={context ? 'faint' : status.archive || stale ? 'dim' : 'default'}
      section={section}
      position={position}
      tabbable={tabbable}
      guides={guides}
      rowRef={rowRef}
      onOpen={() => onOpen(row.id)}
      onReach={built ? undefined : () => setReached(true)}
      data-testid="item-row"
      data-key={row.id}
    >
      <GridCell width="glyph">
        <TypeGlyph type={row.type} dim={dim} />
      </GridCell>
      {group ? (
        <GridCellGroup>
          {title}
          {labels}
        </GridCellGroup>
      ) : (
        <>
          {title}
          {labels}
        </>
      )}
      {!tree && progress !== undefined && (
        <>
          <GridCell width="mini">{barOf}</GridCell>
          <GridCell width="sum" title={counted}>
            {fraction}
          </GridCell>
        </>
      )}
      <GridCell width="id" title={row.id}>
        <Text variant="id" tone={dim ? 'dim' : undefined} keepEnd={idTailStart(row.id)}>
          {row.id}
        </Text>
      </GridCell>
      <GridCell width="status">
        <StatusLabel status={row.status} dim={dim} />
      </GridCell>
      <GridCell width="flag">
        <BlockedMark label={blocked} dim={dim} />
      </GridCell>
      {tree && showProgress && (
        <>
          <GridCell width="bar">{barOf}</GridCell>
          <GridCell width="percent">{bar && `${bar.percent}%`}</GridCell>
          <GridCell width="count" title={counted}>
            {fraction}
          </GridCell>
        </>
      )}
      {/* Every tree row has the menu cell, empty without actions. The menu and its items (in a portal, but inside this row for React) do not open the row. */}
      {(tree || hasMenu) && (
        <GridCell width="menu" ownsClicks={hasMenu}>
          {hasMenu && built && <ItemMenu title={row.title} actions={actions} size="small" tabbable={tabbable ?? true} quiet={quietMenu} />}
        </GridCell>
      )}
    </GridRow>
  );
}
