import { useId } from 'react';
import { Combobox } from '@/components/combobox/combobox';
import type { ItemFilter } from '@/graphql/generated';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { liveStore, type Row } from '@/lib/live-store';
import { TypeBadge, StatusDot } from '@/lib/workflow-badge';
import { moreText, rowsOf } from './model';

/** The debounce of the typed text, as the item feed's search has it. */
const DEBOUNCE_MS = 200;

export interface ItemPickerProps {
  /** Which items may be picked. The typed text goes in as its `search`. */
  filter: ItemFilter;
  /** The visible name of the field. */
  label: string;
  /** IDs to leave out of the list. */
  exclude?: readonly string[];
  onPick: (id: string) => void;
  /** With this, the list offers `labels.create(text)` for a text that names no item. */
  onCreate?: (text: string) => void;
  labels?: { create?: (text: string) => string };
  /** Replaces the query, to share one answer with a neighbour. */
  fetchIds?: FetchIds;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Focuses the input when the picker mounts, for one opened on request. */
  autoFocus?: boolean;
  /** The id of a note that describes the field; it is read with the field while the list is open. */
  describedBy?: string;
}

/**
 * Finds one item among thousands by typing. The server selects the IDs (`itemIds`, once per typed text after the pause); the rows
 * come from the live store, so a title that changed shows at once. The list shows the first 50 and says how many more there are.
 */
export function ItemPicker({ filter, label, exclude, onPick, onCreate, labels, fetchIds = fetchItemIds, onOpenChange, disabled, autoFocus, describedBy }: ItemPickerProps) {
  const labelId = useId();
  const loadItems = async (query: string, signal: AbortSignal): Promise<readonly Row[]> => {
    const text = query.trim();
    const ids = await fetchIds(text ? { ...filter, search: text } : filter, signal);
    const skip = new Set(exclude);
    return rowsOf(skip.size > 0 ? ids.filter((id) => !skip.has(id)) : ids, liveStore.getSnapshot().rows);
  };
  return (
    <div className="grid gap-1">
      <span id={labelId} className="text-xs text-text-muted">
        {label}
      </span>
      <Combobox<Row>
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        autoFocus={autoFocus}
        loadItems={loadItems}
        value={null}
        onValueChange={(row) => row && onPick(row.id)}
        itemLabel={(row) => row.title}
        itemKey={(row) => row.id}
        renderItem={(row) => (
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <StatusDot status={row.status} />
            <span className="min-w-0 flex-1 wrap-anywhere">{row.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-text-muted">
              <TypeBadge type={row.type} />
              <span className="font-mono">{row.id}</span>
            </span>
          </span>
        )}
        onCreate={onCreate}
        debounceMs={DEBOUNCE_MS}
        onOpenChange={onOpenChange}
        disabled={disabled}
        labels={{ more: moreText, ...(labels?.create ? { create: labels.create } : {}) }}
      />
    </div>
  );
}
