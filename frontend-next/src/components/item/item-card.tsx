import { Ban, Layers } from 'lucide-react';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export interface ItemCardProps {
  /** The item: its ID, title, type and status. */
  item: { id: string; title: string; type: string; status: string };
  /** How many children it has; none shown without one or while the store does not know them. */
  childCount?: number;
  /** It is blocked by an item that is not on the board. */
  outside?: boolean;
  /** Open in the drawer. */
  open?: boolean;
  /** On the critical path. */
  critical?: boolean;
  /** Part of a loop of links. */
  loop?: boolean;
  /** One of the two cards of a dependency being drawn. */
  picked?: boolean;
  /** A link to it from the card a dependency is drawn from would close a loop: the blocked mark says so. */
  wouldLoop?: boolean;
  /** Done: it recedes by colour, its frame only off the critical path. */
  dim?: boolean;
  /** Not matched by a search or filter: it recedes, also on the critical path. */
  filtered?: boolean;
}

const QUIET = 'border border-border bg-group';

// The frame and ground of a card: the first that holds wins (beans-hr5l, build contract sections 2 and 9). No look uses opacity.
const frame = ({ loop, picked, open, filtered, critical, dim }: Omit<ItemCardProps, 'item'>) =>
  loop
    ? 'border-2 border-status-danger bg-group'
    : picked
      ? 'border-2 border-dashed border-brand bg-inset'
      : open
      ? 'border-2 border-text-dim bg-inset'
      : filtered
        ? QUIET
        : critical
          ? 'border-2 border-brand bg-group'
          : dim
            ? QUIET
            : 'border border-border-strong bg-group hover:bg-tile';

/** One item as a card of 240 by 80 px: type, ID and status, then two lines of title. It is no button itself; its host is. */
export function ItemCard({ item, childCount, outside = false, open = false, critical = false, loop = false, picked = false, wouldLoop = false, dim = false, filtered = false }: ItemCardProps) {
  // A loop, a picked or the open card keeps its normal text.
  const faded = (dim || filtered) && !loop && !open && !picked;
  return (
    <div data-card={item.id} className={cn('flex h-20 w-60 flex-col justify-center overflow-hidden rounded-md px-2 text-left', frame({ loop, picked, open, filtered, critical, dim }), faded && 'text-text-dim')}>
      <div className="flex h-5 items-center gap-1.5">
        <TypeGlyph type={item.type} dim={faded} />
        <Text variant="id" tone="dim">
          {item.id}
        </Text>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          {wouldLoop ? (
            <span className="inline-flex text-status-danger" data-testid="would-loop">
              <Icon glyph={Ban} />
            </span>
          ) : (
            outside && <BlockedGlyph id={item.id} dim={faded} />
          )}
          {!!childCount && (
            <span className="flex items-center gap-0.5">
              <Icon glyph={Layers} size="small" dim={faded} />
              <Text variant="meta" tone={faded ? 'dim' : undefined}>
                {childCount}
              </Text>
            </span>
          )}
          <StatusLabel status={item.status} dim={faded} />
        </span>
      </div>
      <Text variant="body" clamp tone={faded ? 'dim' : undefined} title={item.title}>
        {item.title}
      </Text>
    </div>
  );
}
