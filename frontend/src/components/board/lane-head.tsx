import { ChevronDown, ChevronRight } from 'lucide-react';
import { memo } from 'react';
import { ItemMenu } from '@/components/item/item-menu';
import { PriorityLabel } from '@/components/item/priority-label';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { cn } from '@/lib/utils';
import { Text } from '@/components/ui/text';
import { LANE_HEAD, type LaneHeading } from '@/lib/board';
import type { ItemAction } from '@/lib/interaction-core';

interface LaneHeadProps {
  /** What the lane is: its name, its counts and, for a container lane, the container. */
  heading: LaneHeading;
  /** The key of the lane, its target for the keys (`#key`). */
  laneKey: string;
  /** Its cells show. */
  open: boolean;
  /** It is the tab stop of the board: its button and its menu are reached with Tab. */
  tabbable: boolean;
  /** A press on the fold button. */
  onToggle: () => void;
  /** The entries of the menu of the container. */
  actions?: readonly ItemAction[];
  /** The container is open in the drawer. */
  current?: boolean;
  /** The room the head has in the box, so it stays at the left and cuts its title while the columns scroll. */
  width?: number;
}

/**
 * The head of a lane of the Board, of fixed height: the fold button with the name and the count of cards, then for a container its
 * status, its progress and its item menu. It stays at the left while the columns scroll.
 */
export const LaneHead = memo(function LaneHead({ heading: { label, item, priority, type, count, done, total }, laneKey, open, tabbable, onToggle, actions, current = false, width }: LaneHeadProps) {
  const name = `${label}, ${count} ${count === 1 ? 'card' : 'cards'}`;
  // Beside an open drawer the box is narrow: the status is its glyph and the bar goes, so the title stays. Under 690 px the
  // fixed slots of the wide head would take the title's room.
  const narrow = width !== undefined && width > 0 && width < 690;
  return (
    <div data-board-item={item?.id} data-board-key={`#${laneKey}`} className="scroll-mt-10 border-t border-border" style={{ height: `${LANE_HEAD}rem` }}>
      {/* Above the edge fade of the board, under its column heads. */}
      <div className="sticky left-0 z-30 flex h-full w-fit min-w-0 items-center gap-3 px-1" style={{ maxWidth: width }}>
        <Button
          icon={open ? ChevronDown : ChevronRight}
          data-board-target=""
          aria-expanded={open}
          aria-current={current || undefined}
          aria-label={name}
          title={label}
          tabIndex={tabbable ? 0 : -1}
          onClick={onToggle}
          className={cn('min-w-0 shrink justify-start px-1 text-text aria-[current]:bg-inset', !narrow && 'w-80')}
        >
          {item && <TypeGlyph type={item.type} decorative />}
          {type !== undefined && <TypeGlyph type={type} decorative />}
          {priority !== undefined && <PriorityLabel priority={priority} symbolOnly />}
          <Text variant="label" truncate>
            {label}
          </Text>
          {/* The words of the visible name stay apart, so the accessible name holds them. */}{' '}
          <Text variant="description">{count}</Text>
        </Button>
        {/* Wide, every head keeps the same slots, also those without a status or a menu: the bars stand in one column. */}
        {(item || !narrow) && (
          // Only the title gives way: a status name with a hyphen would break.
          <span className={cn('flex shrink-0', !narrow && 'w-28')}>{item && <StatusLabel status={item.status} glyphOnly={narrow} />}</span>
        )}
        <span className={narrow ? 'sr-only' : 'flex w-24 shrink-0'}>
          {total ? <ProgressBar done={done!} total={total} label={`${label}: ${done} of ${total} done`} /> : null}
        </span>
        {/* Its width is there before the numbers, so the menu does not move when they come. */}
        {/* Narrow, the room of five figures: a late fraction does not push the menu. More would cut the title of the lane. */}
        <span className={cn('flex shrink-0', narrow ? 'min-w-10 justify-end' : 'w-20')}>
          <Text variant="meta" nowrap>
            {total === 0 ? '–' : total !== undefined && `${done}/${total}${narrow ? '' : ' done'}`}
          </Text>
        </span>
        {((item && actions) || !narrow) && <span className="flex w-6 shrink-0">{item && actions && <ItemMenu title={label} actions={actions} size="small" tabbable={tabbable} />}</span>}
      </div>
    </div>
  );
});
