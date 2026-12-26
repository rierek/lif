/** The entries of the item menu that move an item: its place among its siblings and its parent. Loaded with the drawer and the palette. */
import { ArrowUpDown, Workflow } from 'lucide-react';
import { Placement } from '@/graphql/writes/generated';
import { interaction, noParentReason, type ItemAction } from '@/lib/interactions';
import type { Place } from '@/lib/order';

/** The four places, in menu order: the action, its short name under "Move" and what `placeItem` gets. */
export const PLACES = [
  ['item.first', 'To the top', Placement.First],
  ['item.up', 'One up', Placement.Up],
  ['item.down', 'One down', Placement.Down],
  ['item.last', 'To the bottom', Placement.Last]
] as const;

/** Why the move would change nothing, or `undefined`. */
export function placeOff(position: Placement, place: Place | undefined): string | undefined {
  if (!place || place.of < 2) return 'No other sibling has this status.';
  if (position === Placement.First || position === Placement.Up) return place.at === 1 ? 'Already the first with this status.' : undefined;
  return place.at === place.of ? 'Already the last with this status.' : undefined;
}

/** What a host does with the entries; `trigger` is the menu button, where the focus returns. */
export interface MoveVerbs {
  place: (id: string, position: Placement, trigger: HTMLElement | null) => void;
  unparent: (id: string, trigger: HTMLElement | null) => void;
  /** Opens the step of the command palette that chooses the parent. */
  moveToParent: (id: string, trigger: HTMLElement | null) => void;
}

/** "Move to parent…", alone on a host that shows no hand order (a card of the Board). */
export function parentAction(id: string, item: { type: string }, types: Parameters<typeof noParentReason>[1], moveToParent: MoveVerbs['moveToParent']): ItemAction {
  return {
    id: 'item.parent',
    label: `${interaction('item.parent').label}…`,
    glyph: Workflow,
    keys: interaction('item.parent').keys![0],
    disabled: noParentReason(item.type, types),
    run: (trigger) => moveToParent(id, trigger)
  };
}

/** "Move" with its submenu, and "Move to parent…": the `move` verb of `itemActions`. */
export function moveActions(
  id: string,
  item: { type: string; parentId?: string | null },
  place: Place | undefined,
  types: Parameters<typeof noParentReason>[1],
  verbs: MoveVerbs
): ItemAction[] {
  const places: ItemAction[] = PLACES.map(([action, label, position]) => ({
    id: action,
    label,
    disabled: placeOff(position, place),
    run: (trigger) => verbs.place(id, position, trigger)
  }));
  return [
    {
      id: 'item.move',
      label: 'Move',
      glyph: ArrowUpDown,
      run: () => {},
      items: [
        ...places,
        { id: 'item.unparent', label: interaction('item.unparent').label, separated: true, disabled: item.parentId ? undefined : 'It has no parent.', run: (trigger) => verbs.unparent(id, trigger) }
      ]
    },
    parentAction(id, item, types, verbs.moveToParent)
  ];
}
