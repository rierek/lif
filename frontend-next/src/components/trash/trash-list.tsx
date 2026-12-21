import { Undo2 } from 'lucide-react';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { Text } from '@/components/ui/text';
import { Timestamp } from '@/components/ui/timestamp';
import { TreeGrid } from '@/components/ui/tree-grid';

/** A deleted item as the trash lists it. */
export interface TrashEntry {
  id: string;
  title: string;
  type: string;
  /** When it was deleted, an ISO 8601 date and time. */
  deletedAt: string;
}

type TrashListProps = {
  /** The deleted items, newest first. */
  entries: readonly TrashEntry[];
  /** The IDs whose Restore is on its way; their button is off. */
  restoring: ReadonlySet<string>;
  /** Restore brings the item back with its attachments and links. */
  onRestore: (entry: TrashEntry) => void;
};

const none = () => {};

/** The deleted items, one line each: the type, the title, the ID, when it was deleted and a Restore button named for the item. */
export function TrashList({ entries, restoring, onRestore }: TrashListProps) {
  if (entries.length === 0) return <Text variant="description">The trash is empty.</Text>;
  return (
    <TreeGrid label="Trashed items">
      {entries.map((entry) => (
        <GridRow key={entry.id} data-testid="trashed-item" onOpen={none}>
          <GridCell width="glyph">
            <TypeGlyph type={entry.type} />
          </GridCell>
          <GridCell width="fill" title={entry.title}>
            {entry.title}
          </GridCell>
          <GridCell width="id" title={entry.id}>
            <Text variant="id" tone="dim">
              {entry.id}
            </Text>
          </GridCell>
          <GridCell width="chips">
            <Text variant="meta">
              Deleted <Timestamp value={entry.deletedAt} />
            </Text>
          </GridCell>
          <GridCell width="chips" ownsClicks>
            <Button appearance="outline" size="small" icon={Undo2} label={`Restore ${entry.title}`} disabled={restoring.has(entry.id)} onClick={() => onRestore(entry)}>
              Restore
            </Button>
          </GridCell>
        </GridRow>
      ))}
    </TreeGrid>
  );
}
