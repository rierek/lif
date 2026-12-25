import type { Ref } from 'react';
import type { ItemRowFragment } from '@/graphql/generated';
import type { Glyph } from '@/lib/glyphs';
import type { ItemAction } from '@/lib/interaction-core';
import { useWorkflow } from '@/lib/workflow';
import { Badge } from '@/components/ui/badge';
import { GridCell, GridRow, type RowGuides } from '@/components/ui/grid-row';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { BlockedGlyph } from './blocked-glyph';
import { ItemMenu } from './item-menu';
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
  /** Units of work done over all units below it. Pass it for a container only; a leaf shows no bar. */
  progress?: { done: number; total: number };
  /** In a tree: the progress cells (bar, percentage, done of all) show. Without them the row has none, and the grid has no such columns. */
  showProgress?: boolean;
  /** A container that holds no work yet: its count shows a dash instead of a bar. */
  empty?: boolean;
  /** Small labels after the title ("all done"). */
  chips?: readonly RowChip[];
  /** Whether the children show. Meaningful with `onToggle`. */
  expanded?: boolean;
  /** Tree rows: adds the expand toggle. Leave it out for a leaf: the row then reserves the toggle space and shows nothing in it. */
  onToggle?: () => void;
  /** Marks the row as the one open in the preview. */
  current?: boolean;
  /** Shown as the way to a match of a filter, not as a match: it recedes further. */
  context?: boolean;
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
  actions?: readonly ItemAction[];
  /** The address of the item: its title is a link, so a click with a modifier or the middle button opens it in a new tab. A plain click is the row's. */
  href?: string;
  /** Called with the item ID when the row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
}

/**
 * One item as a row of a list or a tree grid: type, title, ID, status with its name, the blocked glyph, for a container its progress (bar,
 * percentage, done of all), and its menu; in a tree also the toggle and the guide lines (GridRow). Render it inside
 * `role="grid"` or `role="treegrid"`. The whole row opens the preview. A list row (no `level`) shows no progress cells, and no menu cell
 * without actions.
 */
export function ItemRow({ row, level, progress, showProgress = true, empty, chips = [], expanded, onToggle, current, context, section, position, tabbable, guides, rowRef, actions = [], href, onOpen }: ItemRowProps) {
  const workflow = useWorkflow();
  const status = workflow.status(row.status);
  const dim = status.archive || context === true;
  const bar = progress && progress.total > 0 && !empty ? progress : undefined;
  const percent = bar ? Math.round((bar.done / bar.total) * 100) : 0;
  const tree = level !== undefined;
  return (
    <GridRow
      level={level}
      expanded={expanded}
      onToggle={onToggle}
      toggleLabel={`${expanded ? 'Collapse' : 'Expand'} ${row.title}`}
      current={current}
      tone={context ? 'faint' : status.archive ? 'dim' : 'default'}
      section={section}
      position={position}
      tabbable={tabbable}
      guides={guides}
      rowRef={rowRef}
      onOpen={() => onOpen(row.id)}
      data-testid="item-row"
      data-key={row.id}
    >
      <GridCell width="glyph">
        <TypeGlyph type={row.type} dim={dim} />
      </GridCell>
      <GridCell width="fill" title={row.title} href={href}>
        {row.title}
      </GridCell>
      {chips.length > 0 && (
        <GridCell width="chips">
          {chips.map((chip) => {
            const { label, icon } = typeof chip === 'string' ? { label: chip, icon: undefined } : chip;
            return (
              <Badge key={label} appearance="outline" icon={icon}>
                {label}
              </Badge>
            );
          })}
        </GridCell>
      )}
      <GridCell width="id" title={row.id}>
        <Text variant="id" tone={dim ? 'dim' : undefined}>
          {row.id}
        </Text>
      </GridCell>
      <GridCell width="status">
        <StatusLabel status={row.status} dim={dim} />
      </GridCell>
      <GridCell width="flag">
        <BlockedGlyph id={row.id} dim={dim} />
      </GridCell>
      {tree && showProgress && (
        <>
          <GridCell width="bar">{bar && <ProgressBar done={bar.done} total={bar.total} label="Work done" dim={dim} />}</GridCell>
          <GridCell width="percent">{bar && `${percent}%`}</GridCell>
          <GridCell width="count" title={empty ? 'No items yet' : bar ? `${bar.done} of ${bar.total} items done` : undefined}>
            {empty ? '–' : bar && `${bar.done}/${bar.total}`}
          </GridCell>
        </>
      )}
      {/* Every tree row has the menu cell, empty without actions. The menu and its items (in a portal, but inside this row for React) do not open the row. */}
      {(tree || actions.length > 0) && (
        <GridCell width="menu" ownsClicks={actions.length > 0}>
          {actions.length > 0 && <ItemMenu title={row.title} actions={actions} size="small" tabbable={tabbable ?? true} />}
        </GridCell>
      )}
    </GridRow>
  );
}
