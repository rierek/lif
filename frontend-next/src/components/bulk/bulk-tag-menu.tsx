import { Combobox } from '@/components/combobox/combobox';
import { Popover, PopoverHeading, PopoverList, PopoverRow } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { tagOptions } from '@/components/find/facet-state';
import type { Row } from '@/lib/live-store';
import { bulkChanges, onItems, previewText } from './bulk-model';

type BulkTagMenuProps = {
  /** The checked items. */
  rows: readonly Row[];
  /** Every tag a person may add, sorted by name. */
  options: readonly string[];
  /** Why the tags cannot change now. */
  disabled?: string | null;
  /** Add the tag, existing or new, to the items that lack it. */
  onAdd: (tag: string) => void;
  /** Remove the tag from the items that have it. */
  onRemove: (tag: string) => void;
};

const text = (tag: string) => tag;

/**
 * The tags of the checked items: a field that adds a tag, existing or new, and the tags the items have, each with how many have it,
 * to take away from all of them. A pick closes the panel.
 */
export function BulkTagMenu({ rows, options, disabled = null, onAdd, onRemove }: BulkTagMenuProps) {
  return (
    <Popover label="Tags" disabled={disabled}>
      {(close) => (
        <TagPanel
          rows={rows}
          options={options}
          onAdd={(tag) => {
            close();
            onAdd(tag);
          }}
          onRemove={(tag) => {
            close();
            onRemove(tag);
          }}
        />
      )}
    </Popover>
  );
}

// Its own component, so the counts are worked out only while the panel is open.
function TagPanel({ rows, options, onAdd, onRemove }: Omit<BulkTagMenuProps, 'disabled'>) {
  const preview = (tag: string) => previewText(bulkChanges(rows, 'addTags', tag).length, rows.length);
  const present = tagOptions(rows);
  return (
    <>
      <PopoverHeading>Add a tag</PopoverHeading>
      <Combobox
        aria-label="Add a tag to the checked items"
        placeholder="Tag name"
        items={options}
        value={null}
        onValueChange={(tag) => tag !== null && onAdd(tag)}
        itemLabel={text}
        itemKey={text}
        onCreate={onAdd}
        renderItem={(tag) => (
          <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-3">
            {tag}
            <Text variant="meta">{preview(tag)}</Text>
          </span>
        )}
        labels={{ create: (tag) => `Add “${tag}” as a new tag · ${preview(tag)}` }}
      />
      <PopoverHeading>Remove a tag</PopoverHeading>
      {present.length === 0 && <Text variant="meta">No tags on the checked items.</Text>}
      <PopoverList>
        {present.map((tag) => (
          <PopoverRow key={tag} detail={onItems(bulkChanges(rows, 'removeTags', tag).length)} onClick={() => onRemove(tag)}>
            {tag}
          </PopoverRow>
        ))}
      </PopoverList>
    </>
  );
}
