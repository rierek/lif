import type { ComponentProps } from 'react';
import { TreeGrid } from '@/components/ui/tree-grid';
import { ItemRow, type RowChip } from './item-row';

/** One row of an ItemList: the item and the small labels after its title ("from a parent"). */
export interface ItemListEntry {
  row: ComponentProps<typeof ItemRow>['row'];
  chips?: readonly RowChip[];
  /** The item menu of the row (`itemActions`). */
  actions?: ComponentProps<typeof ItemRow>['actions'];
}

type ItemListProps = {
  /** The accessible name of the list ("Children", "Blocked by"). */
  label: string;
  /** The item whose list this is (`data-of`): a move asks whether it is on screen. */
  of?: string;
  /** The items, in order. */
  entries: readonly ItemListEntry[];
  /** The address of an item: each title is a link, so a click with a modifier or the middle button opens the item in a new tab. */
  href?: (id: string) => string;
  /** Called with the item ID when a row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
};

/**
 * Items as a stacked list of ItemRows (list mode: no level, no toggle, no progress): type, title, ID, status and the blocked glyph, the
 * cells of the item tables. It is a container: the ID gives way below 24rem, the status name below 48rem. The whole row opens the item.
 */
export function ItemList({ label, of, entries, href, onOpen }: ItemListProps) {
  return (
    <TreeGrid label={label} of={of}>
      {entries.map(({ row, chips, actions }) => (
        <ItemRow key={row.id} row={row} chips={chips} actions={actions} href={href?.(row.id)} onOpen={onOpen} />
      ))}
    </TreeGrid>
  );
}
