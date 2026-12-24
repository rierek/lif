import { useId, type RefObject } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { TypeGlyph } from '@/components/item/type-glyph';
import type { ItemFilter } from '@/graphql/writes/generated';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { liveStore, type Row } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { moreText, rowsOf } from './model';

/** The pause after the last key before the server is asked, as the search of the items page has it. */
const DEBOUNCE_MS = 200;

export type ItemPickerProps = {
  /** Which items may be picked. The typed text goes in as its `search`. */
  filter: ItemFilter;
  /** The visible name of the field. */
  label: string;
  /** IDs to leave out of the list (the present parent). */
  exclude?: readonly string[];
  /** A pick: the ID of the item. */
  onPick: (id: string) => void;
  /** With this, the list offers `labels.create(text)` for a text that names no item. */
  onCreate?: (text: string) => void;
  /** The text of the create option. */
  labels?: { create?: (text: string) => string };
  /** Replaces the query, to share one answer with a neighbour (ParentPicker) or to answer in a story. */
  fetchIds?: FetchIds;
  /** The list opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Focuses the input when the picker mounts, for one opened on request. */
  autoFocus?: boolean;
  /** The id of a note that describes the field; it is read with the field while the list is open. */
  describedBy?: string;
  /** The list opens below this element instead of the input, so it covers nothing between them. */
  popupAnchor?: RefObject<HTMLElement | null>;
};

/**
 * Finds one item among thousands by typing. The server selects the IDs (`itemIds`, once per typed text after a pause of 200 ms); the rows
 * come from the live store, so a title that changed shows at once. Each option shows the status, the title, the type and the ID; the list
 * shows the first 50 and says how many more there are.
 */
export function ItemPicker({ filter, label, exclude, onPick, onCreate, labels, fetchIds = fetchItemIds, onOpenChange, autoFocus, describedBy, popupAnchor }: ItemPickerProps) {
  const labelId = useId();
  const workflow = useWorkflow();
  const loadItems = async (query: string, signal: AbortSignal): Promise<readonly Row[]> => {
    const text = query.trim();
    const ids = await fetchIds(text ? { ...filter, search: text } : filter, signal);
    const skip = new Set(exclude);
    return rowsOf(skip.size > 0 ? ids.filter((id) => !skip.has(id)) : ids, liveStore.getSnapshot().rows);
  };
  return (
    <div className="grid w-full gap-1">
      <Text variant="meta" id={labelId}>
        {label}
      </Text>
      <Combobox<Row>
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        autoFocus={autoFocus}
        popupAnchor={popupAnchor}
        loadItems={loadItems}
        value={null}
        onValueChange={(row) => row && onPick(row.id)}
        itemLabel={(row) => row.title}
        itemKey={(row) => row.id}
        renderItem={(row) => {
          const status = workflow.status(row.status);
          return (
            <span className="flex min-w-0 flex-1 items-start gap-2">
              <span className="flex h-5 items-center">
                <Icon glyph={status.glyph} tone={status.color} label={status.name} size="small" />
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{row.title}</span>
              <span className="flex shrink-0 items-center gap-2">
                <TypeGlyph type={row.type} />
                <Text variant="id">{row.id}</Text>
              </span>
            </span>
          );
        }}
        onCreate={onCreate}
        debounceMs={DEBOUNCE_MS}
        onOpenChange={onOpenChange}
        labels={{ more: moreText, ...(labels?.create && { create: labels.create }) }}
      />
    </div>
  );
}
