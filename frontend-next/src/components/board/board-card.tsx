import { GripVertical } from 'lucide-react';
import { memo, type HTMLAttributes, type Ref } from 'react';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { ItemMenu } from '@/components/item/item-menu';
import { PriorityLabel } from '@/components/item/priority-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cardName, PITCH } from '@/lib/board';
import { useBlocked } from '@/lib/blocked';
import type { ItemAction } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';

interface BoardCardProps {
  /** The item. */
  row: Row;
  /** The title of its parent, when the board knows it and no lane head says it already. */
  parent?: string;
  /** Its item is open in the drawer. */
  open: boolean;
  /** It is the tab stop of the board: its title and its menu are reached with Tab. */
  tabbable: boolean;
  /** The entries of its menu; none on the card in the hand. */
  actions?: readonly ItemAction[];
  /** A press on the card. */
  onOpen: (id: string) => void;
  /** Its place among the cards of its cell, from 0. */
  index: number;
  /** How many cards the cell shows. */
  of: number;
  /** The cell draws only the cards in view: the card stands at its place by itself. */
  placed?: boolean;
  /** The card can be dragged: the handlers of the drag and its node. A finger drags by the grip it then shows. */
  drag?: HTMLAttributes<HTMLLIElement>;
  nodeRef?: Ref<HTMLLIElement>;
  /** The card is in the hand: this is the place it left. */
  lifted?: boolean;
}

/**
 * One card of the Board, a list item of fixed height: the type glyph, the title as the button that opens the item (its press area
 * is the whole card) and the item menu, then the ID, the parent, a priority that is not the default and the blocked mark.
 */
export const BoardCard = memo(function BoardCard({ row, parent, open, tabbable, actions, onOpen, index, of, placed = false, drag, nodeRef, lifted }: BoardCardProps) {
  const workflow = useWorkflow();
  const blocked = useBlocked(row.id);
  const priority = row.priority && row.priority !== workflow.defaults.priority ? row.priority : undefined;
  return (
    <li
      {...drag}
      ref={nodeRef}
      data-lifted={lifted || undefined}
      data-board-item={row.id}
      data-board-key={row.id}
      data-open={open || undefined}
      aria-posinset={index + 1}
      aria-setsize={of}
      style={placed ? { position: 'absolute', insetInline: 0, top: `${index * PITCH}rem` } : undefined}
      className={`group relative flex h-20 min-w-0 scroll-mt-10 flex-col justify-between rounded-md border border-border bg-tile px-2 py-1.5 hover:border-border-strong has-[[data-board-target]:focus-visible]:outline-2 has-[[data-board-target]:focus-visible]:outline-offset-2 has-[[data-board-target]:focus-visible]:outline-focus-ring data-open:border-text-dim data-open:bg-inset data-open:ring-1 data-open:ring-text-dim data-open:ring-inset data-lifted:border-dashed data-lifted:border-border-strong data-lifted:bg-canvas ${drag ? 'select-none' : ''}`}
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex shrink-0">
          <TypeGlyph type={row.type} />
        </span>
        <Button
          appearance="link"
          size="small"
          data-board-target=""
          aria-label={cardName(row, workflow, { blocked, parent })}
          aria-current={open || undefined}
          title={row.title}
          tabIndex={tabbable ? 0 : -1}
          onClick={() => onOpen(row.id)}
          // The card draws the focus ring; the press area is the card.
          className="static block min-w-0 flex-1 cursor-pointer text-left text-sm leading-snug text-text outline-none after:absolute after:inset-0 after:block hover:no-underline focus-visible:outline-none"
        >
          <span className="line-clamp-2 wrap-anywhere group-data-lifted:text-text-dim">{row.title}</span>
        </Button>
        {/* Its room is kept, so nothing moves when it shows. */}
        <span className="relative z-10 -my-0.5 -mr-1 flex shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-coarse:opacity-100">
          {/* Without a menu its room stays, so the title does not wrap anew. */}
          {actions ? <ItemMenu title={row.title} actions={actions} size="small" tabbable={tabbable} /> : <span className="size-6" />}
        </span>
      </div>
      {drag && (
        // For a finger only: elsewhere on the card it scrolls. In the room left of the ID, so nothing moves.
        <span data-grip="" aria-hidden onClick={() => onOpen(row.id)} className="absolute bottom-0 left-0 z-10 hidden size-(--control-height) touch-none items-end pb-1.5 pl-2 text-text-dim pointer-coarse:flex">
          <Icon glyph={GripVertical} size="small" />
        </span>
      )}
      <div className="flex h-4 min-w-0 items-center gap-2 pl-6">
        <span className="min-w-0 truncate" title={row.id}>
          <Text variant="id" tone="dim">
            {row.id}
          </Text>
        </span>
        {parent && (
          <span className="min-w-12 flex-1 basis-0 truncate" title={parent}>
            <Text variant="meta" tone="dim">
              {parent}
            </Text>
          </span>
        )}
        {/* Above the press area of the title, so each mark says its word on hover; a press still opens the item. */}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {priority && (
            <span className="relative z-10" title={`${priority} priority`} onClick={() => onOpen(row.id)}>
              <PriorityLabel priority={priority} symbolOnly={workflow.priority(priority).symbol !== ''} />
            </span>
          )}
          {blocked && (
            <span className="relative z-10 flex" title="Blocked" onClick={() => onOpen(row.id)}>
              <BlockedGlyph id={row.id} />
            </span>
          )}
        </span>
      </div>
    </li>
  );
});
