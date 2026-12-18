import type { CSSProperties, KeyboardEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ItemRowFragment } from '@/graphql/generated';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { StatusGlyph } from '@/components/item/status-glyph';
import { TypeIcon } from '@/components/item/type-icon';
import { IconButton } from '@/components/ui/icon-button';
import { IdText } from '@/components/ui/id-text';
import { ProgressBar } from '@/components/ui/progress-bar';

interface TreeRowProps {
  /** The item to show. */
  row: ItemRowFragment;
  /** Nesting level: 0 for a top row. Each level indents by one toggle width and adds one guide line. */
  depth: number;
  /** Children done over all children. Pass it for a container only; a leaf shows no bar. */
  progress?: { done: number; total: number };
  /** Whether the children show. Meaningful with `onToggle`. */
  expanded?: boolean;
  /** Adds the expand toggle. Leave it out for a leaf: the row then reserves the toggle space and shows nothing in it. */
  onToggle?: () => void;
  /** Marks the row as the one open in the preview. */
  current?: boolean;
  /** Called with the item ID when the row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
}

const CELL = 'flex shrink-0 items-center';

/** One item as a row of a tree grid: toggle, type, title, ID, status and, for a container, progress. Render it inside `role="treegrid"`. The whole row opens the preview. */
export function TreeRow({ row, depth, progress, expanded, onToggle, current, onOpen }: TreeRowProps) {
  const workflow = useWorkflow();
  const dim = workflow.status(row.status).archive;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys on the toggle belong to the toggle.
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    onOpen(row.id);
  };
  return (
    <div
      role="row"
      tabIndex={0}
      aria-level={depth + 1}
      aria-expanded={onToggle ? Boolean(expanded) : undefined}
      aria-current={current ? 'true' : undefined}
      data-testid="tree-row"
      style={{ '--depth': depth } as CSSProperties}
      onClick={() => onOpen(row.id)}
      onKeyDown={onKeyDown}
      className={cn(
        'relative flex h-(--row-height) cursor-pointer items-center gap-2 border-b border-hairline pr-3 pl-[calc(0.5rem+var(--depth)*1.5rem)] text-sm',
        'hover:bg-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
        current && 'bg-wash-current hover:bg-wash-current',
        dim ? 'text-text-dim' : 'text-text'
      )}
    >
      {Array.from({ length: depth }, (_, level) => (
        <span
          key={level}
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-px bg-hairline"
          style={{ left: `calc(0.5rem + ${level} * 1.5rem + 0.75rem)` }}
        />
      ))}
      <span role="gridcell" className={cn(CELL, 'size-6 justify-center')}>
        {onToggle && (
          <IconButton
            label={`${expanded ? 'Collapse' : 'Expand'} ${row.title}`}
            aria-expanded={Boolean(expanded)}
            // A 24 px button whose hit area grows to the row height (44 px under a coarse pointer), never past the row.
            className="relative size-6 after:absolute after:-inset-x-2.5 after:-inset-y-[calc((var(--row-height)-1.5rem)/2)]"
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
          >
            <ChevronRight aria-hidden className={cn('size-4 transition-transform', expanded && 'rotate-90')} />
          </IconButton>
        )}
      </span>
      <span role="gridcell" className={CELL}>
        <TypeIcon type={row.type} dim={dim} />
      </span>
      <span role="gridcell" title={row.title} className={cn('min-w-0 flex-1 truncate', depth === 0 && 'font-semibold', depth === 1 && 'font-medium')}>
        {row.title}
      </span>
      <span role="gridcell" className={cn(CELL, 'w-24')}>
        <IdText id={row.id} dim={dim} />
      </span>
      <span role="gridcell" className={CELL}>
        <StatusGlyph status={row.status} dim={dim} />
      </span>
      <span role="gridcell" className={cn(CELL, 'w-16')}>
        {progress && <ProgressBar done={progress.done} total={progress.total} label="Children done" dim={dim} />}
      </span>
    </div>
  );
}
