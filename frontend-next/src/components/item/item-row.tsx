import type { CSSProperties, KeyboardEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ItemRowFragment } from '@/graphql/generated';
import type { ItemAction } from '@/lib/item-actions';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { Button } from '@/components/ui/button';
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

const CELL = 'flex shrink-0 items-center';

/**
 * One item as a row of a list or a tree grid: type, title, ID, status, for a container its progress, and its menu; in
 * a tree also the toggle and the guide lines. Render it inside `role="grid"` or `role="treegrid"`. The whole row opens
 * the preview.
 */
export function ItemRow({ row, level, progress, expanded, onToggle, current, actions = [], onOpen }: ItemRowProps) {
  const workflow = useWorkflow();
  const status = workflow.status(row.status);
  const type = workflow.type(row.type);
  const dim = status.archive;
  const tree = level !== undefined;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys on the toggle and the menu belong to them.
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onOpen(row.id);
  };
  return (
    <div
      role="row"
      tabIndex={0}
      aria-level={tree ? level + 1 : undefined}
      aria-expanded={onToggle ? Boolean(expanded) : undefined}
      aria-current={current ? 'true' : undefined}
      data-testid="item-row"
      style={tree ? ({ '--depth': level } as CSSProperties) : undefined}
      onClick={() => onOpen(row.id)}
      onKeyDown={onKeyDown}
      className={cn(
        'relative flex h-(--row-height) cursor-pointer items-center gap-2 border-b border-hairline pr-3 text-sm',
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
        <span role="gridcell" className={cn(CELL, 'size-6 justify-center')}>
          {onToggle && (
            <Button
              icon={ChevronRight}
              label={`${expanded ? 'Collapse' : 'Expand'} ${row.title}`}
              size="small"
              aria-expanded={Boolean(expanded)}
              className="[&_svg]:transition-transform aria-expanded:[&_svg]:rotate-90"
              onClick={(event) => {
                event.stopPropagation();
                onToggle();
              }}
            />
          )}
        </span>
      )}
      <span role="gridcell" className={CELL}>
        <Icon glyph={type.glyph} tone={type.color} dim={dim} label={type.name} data-testid="type-icon" data-known={type.known} />
      </span>
      <span role="gridcell" title={row.title} className={cn('min-w-0 flex-1 truncate', level === 0 && 'font-semibold', level === 1 && 'font-medium')}>
        {row.title}
      </span>
      <span role="gridcell" className={cn(CELL, 'w-24')}>
        <Text variant="id" tone={dim ? 'dim' : undefined}>
          {row.id}
        </Text>
      </span>
      <span role="gridcell" className={CELL}>
        <Icon glyph={status.glyph} tone={status.color} dim={dim} label={status.name} data-testid="status" data-known={status.known} data-color={status.color} />
      </span>
      <span role="gridcell" className={cn(CELL, 'w-16')}>
        {progress && <ProgressBar done={progress.done} total={progress.total} label="Children done" dim={dim} />}
      </span>
      {/* Every row has the menu cell, empty without actions. The menu and its items (in a portal, but inside this row for React) do not open the row. */}
      <span role="gridcell" className={cn(CELL, 'size-6 justify-center')} onClick={actions.length > 0 ? (event) => event.stopPropagation() : undefined}>
        {actions.length > 0 && <ItemMenu title={row.title} actions={actions} size="small" />}
      </span>
    </div>
  );
}
