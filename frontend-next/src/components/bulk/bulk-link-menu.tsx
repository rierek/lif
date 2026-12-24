import { useMemo } from 'react';
import { ItemPicker } from '@/components/item-picker/item-picker';
import { rowsOf } from '@/components/item-picker/model';
import { Popover, PopoverHeading, PopoverList, PopoverRow } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import type { FetchIds } from '@/lib/item-ids';
import type { Row } from '@/lib/live-store';
import { useSnapshot } from '@/lib/use-items';
import { linkedTo, linkIndex, onItems } from './bulk-model';

type BulkLinkMenuProps = {
  /** The link direction of the checked items. */
  direction: 'blockedBy' | 'blocking';
  /** The checked items. */
  rows: readonly Row[];
  /** Why the links cannot change now. */
  disabled?: string | null;
  /** Link the checked items with this item; the server refuses a bad target. */
  onAdd: (id: string) => void;
  /** Remove the link with this item. */
  onRemove: (id: string) => void;
  /** Replaces the query of the picker (a story answers it). */
  fetchIds?: FetchIds;
};

const LABEL = { blockedBy: 'Blocked by', blocking: 'Blocking' } as const;
const ANY = {};

/**
 * One link direction of the checked items: a search that adds a link to all of them, and the items any of them is linked to in this
 * direction (whichever file declares the link), each with how many, to remove. A pick closes the panel.
 */
export function BulkLinkMenu({ direction, rows, disabled = null, onAdd, onRemove, fetchIds }: BulkLinkMenuProps) {
  return (
    <Popover label={LABEL[direction]} disabled={disabled}>
      {(close) => (
        <LinkPanel
          direction={direction}
          rows={rows}
          fetchIds={fetchIds}
          onAdd={(id) => {
            close();
            onAdd(id);
          }}
          onRemove={(id) => {
            close();
            onRemove(id);
          }}
        />
      )}
    </Popover>
  );
}

// Its own component, so the link index (it walks every live row) is built only while the panel is open.
function LinkPanel({ direction, rows, onAdd, onRemove, fetchIds }: Omit<BulkLinkMenuProps, 'disabled'>) {
  const { rows: live } = useSnapshot();
  const linked = useMemo(() => linkedTo(rows, direction, linkIndex(live.values())), [rows, direction, live]);
  const removable = rowsOf([...linked.keys()], live);
  const name = LABEL[direction].toLowerCase();
  return (
    <>
      <div className="p-1">
        <ItemPicker filter={ANY} label={`Add ${name}`} autoFocus fetchIds={fetchIds} onPick={onAdd} />
      </div>
      <PopoverHeading>{`Remove ${name}`}</PopoverHeading>
      {removable.length === 0 && <Text variant="meta">No links to remove.</Text>}
      <PopoverList>
        {removable.map((row) => (
          <PopoverRow key={row.id} detail={onItems(linked.get(row.id)!)} onClick={() => onRemove(row.id)}>
            {row.title}{' '}
            <Text variant="id" tone="dim">
              {row.id}
            </Text>
          </PopoverRow>
        ))}
      </PopoverList>
    </>
  );
}
