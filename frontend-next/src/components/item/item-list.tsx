import type { ComponentProps } from 'react';
import { TreeGrid } from '@/components/ui/tree-grid';
import { ItemRow } from './item-row';

/** One row of an ItemList: the item and the small labels after its title ("from a parent"). */
export interface ItemListEntry {
  row: ComponentProps<typeof ItemRow>['row'];
  chips?: readonly string[];
}

type ItemListProps = {
  /** The accessible name of the list ("Children", "Blocked by"). */
  label: string;
  /** The items, in order. */
  entries: readonly ItemListEntry[];
  /** Called with the item ID when a row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
};

/**
 * Items as a stacked list of ItemRows (list mode: no level, no toggle, no progress): type, title, ID, status and the blocked glyph, the
 * cells of the item tables. It is a container: the ID gives way below 24rem, the status name below 48rem. The whole row opens the item.
 */
export function ItemList({ label, entries, onOpen }: ItemListProps) {
  return (
    <TreeGrid label={label}>
      {entries.map(({ row, chips }) => (
        <ItemRow key={row.id} row={row} chips={chips} onOpen={onOpen} />
      ))}
    </TreeGrid>
  );
}
