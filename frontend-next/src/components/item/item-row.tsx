import type { ItemRowFragment } from '@/graphql/generated';
import type { ItemAction } from '@/lib/item-actions';
import { useWorkflow } from '@/lib/workflow';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { ItemMenu } from './item-menu';

interface ItemRowProps {
  /** The item to show. */
  row: ItemRowFragment;
  /**
   * Nesting level in a tree: 0 for a top row; each level indents by one toggle width and adds one guide line. Leave it
   * out for a row of a list: no indent, no toggle space, no `aria-level`.
   */
  level?: number;
  /** Children done over all children. Pass it for a container only; a leaf shows no bar. */
  progress?: { done: number; total: number };
  /** Whether the children show. Meaningful with `onToggle`. */
  expanded?: boolean;
  /** Tree rows: adds the expand toggle. Leave it out for a leaf: the row then reserves the toggle space and shows nothing in it. */
  onToggle?: () => void;
  /** Marks the row as the one open in the preview. */
  current?: boolean;
  /** The actions of the item (`itemActions`); the row shows its kebab menu when there is one. */
  actions?: readonly ItemAction[];
  /** Called with the item ID when the row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
}

/**
 * One item as a row of a list or a tree grid: type, title, ID, status, for a container its progress, and its menu; in
 * a tree also the toggle and the guide lines (GridRow). Render it inside `role="grid"` or `role="treegrid"`. The whole
 * row opens the preview.
 */
export function ItemRow({ row, level, progress, expanded, onToggle, current, actions = [], onOpen }: ItemRowProps) {
  const workflow = useWorkflow();
  const status = workflow.status(row.status);
  const type = workflow.type(row.type);
  const dim = status.archive;
  return (
    <GridRow
      level={level}
      expanded={expanded}
      onToggle={onToggle}
      toggleLabel={`${expanded ? 'Collapse' : 'Expand'} ${row.title}`}
      current={current}
      dim={dim}
      onOpen={() => onOpen(row.id)}
      data-testid="item-row"
    >
      <GridCell width="glyph">
        <Icon glyph={type.glyph} tone={type.color} dim={dim} label={type.name} data-testid="type-icon" data-known={type.known} />
      </GridCell>
      <GridCell width="fill" title={row.title}>
        {row.title}
      </GridCell>
      <GridCell width="id">
        <Text variant="id" tone={dim ? 'dim' : undefined}>
          {row.id}
        </Text>
      </GridCell>
      <GridCell width="glyph">
        <Icon glyph={status.glyph} tone={status.color} dim={dim} label={status.name} data-testid="status" data-known={status.known} data-color={status.color} />
      </GridCell>
      <GridCell width="meter">{progress && <ProgressBar done={progress.done} total={progress.total} label="Children done" dim={dim} />}</GridCell>
      {/* Every row has the menu cell, empty without actions. The menu and its items (in a portal, but inside this row for React) do not open the row. */}
      <GridCell width="menu" ownsClicks={actions.length > 0}>
        {actions.length > 0 && <ItemMenu title={row.title} actions={actions} size="small" />}
      </GridCell>
    </GridRow>
  );
}
