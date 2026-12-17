import { useId, useMemo } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { tagOptions } from '@/components/find/facet-state';
import { ReasonText, disabledText } from '@/components/item-edit/write-notice';
import type { ItemPatch } from '@/lib/live-store';
import { useItemWrite } from '@/lib/use-item-write';
import { useSnapshot } from '@/lib/use-items';

const label = (tag: string) => tag;

/**
 * The tags of an item as chips in a multiple-choice combobox over `options`, with `Create "<text>"` for a new tag. A change is emitted as the
 * difference only (`addTags`, `removeTags`): the picker knows no draft and no etag. A tag the server refuses is the writer's business.
 */
export function TagPicker({ tags, options, onPick, disabled, labelledBy }: { tags: readonly string[]; options: readonly string[]; onPick: (patch: ItemPatch) => void; disabled?: boolean; labelledBy: string }) {
  // The chips must be in the list, also a tag no row has yet (just added, not live yet).
  const items = useMemo(() => tagOptions([{ tags: options }, { tags }]), [options, tags]);
  return (
    <Combobox
      multiple
      aria-labelledby={labelledBy}
      items={items}
      itemLabel={label}
      itemKey={label}
      value={tags}
      onValueChange={(next) => {
        const addTags = next.filter((tag) => !tags.includes(tag));
        const removeTags = tags.filter((tag) => !next.includes(tag));
        onPick({ ...(addTags.length > 0 && { addTags }), ...(removeTags.length > 0 && { removeTags }) });
      }}
      onCreate={(text) => onPick({ addTags: [text] })}
      placeholder="Add a tag"
      disabled={disabled}
    />
  );
}

/** The tags of the item in the live store, written through the writer. */
export function ItemTags({ id, labelledBy }: { id: string; labelledBy: string }) {
  const write = useItemWrite(id);
  const { rows } = useSnapshot();
  const options = useMemo(() => tagOptions(rows.values()), [rows]);
  const reasonId = useId();
  if (!write.shown) return null;
  const reason = disabledText(write.disabledReason);
  return (
    // A disabled field cannot take the focus or the tooltip: the group carries the name and the reason.
    <div role="group" aria-labelledby={labelledBy} aria-describedby={reason === null ? undefined : reasonId} title={reason ?? undefined}>
      {reason !== null && <ReasonText id={reasonId} text={reason} />}
      <TagPicker tags={write.shown.tags} options={options} onPick={(patch) => void write.write(patch)} disabled={reason !== null} labelledBy={labelledBy} />
    </div>
  );
}
