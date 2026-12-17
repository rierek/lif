import { useId, useMemo, useRef, useState } from 'react';
import type { ItemFilter } from '@/graphql/generated';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { liveStore } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { ItemPicker } from './item-picker';
import { leftOut, typesOf } from './model';

/** Who the parent is for: these items (one or many), or a new item of this type. */
export type ParentFor = { items: string | readonly string[] } | { type: string };

export interface ParentPickerProps {
  parentFor: ParentFor;
  label: string;
  /** IDs to leave out, such as the present parent. */
  exclude?: readonly string[];
  onPick: (id: string) => void;
  /** With this, the picker offers `Clear parent`. */
  onClear?: () => void;
  onCreate?: (text: string) => void;
  labels?: { create?: (text: string) => string };
  fetchIds?: FetchIds;
  /** The reason the picker is off, as the drawer controls give it: the field and `Clear parent` stay in the page and name it. */
  off?: string | null;
  /** Focuses the input when the picker mounts, for one opened on request. */
  autoFocus?: boolean;
}

const filterOf = (parentFor: ParentFor): ItemFilter =>
  'items' in parentFor ? { eligibleParentFor: typeof parentFor.items === 'string' ? [parentFor.items] : [...parentFor.items] } : { eligibleParentForType: parentFor.type };

/**
 * An `ItemPicker` of the items that may hold the given ones. When the list opens it asks the server once for the whole eligible set
 * (no search text) and tells what the list shows and how many live items it leaves out, so a person who misses an item sees why.
 * That answer also serves the list while no text is typed: one query, not two.
 */
export function ParentPicker({ parentFor, label, exclude, onPick, onClear, onCreate, labels, fetchIds = fetchItemIds, off = null, autoFocus }: ParentPickerProps) {
  const workflow = useWorkflow();
  const filter = useMemo(() => filterOf(parentFor), [parentFor]);
  const [eligible, setEligible] = useState<readonly string[] | undefined>();
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const whole = useRef<Promise<readonly string[]> | undefined>(undefined);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    const set = fetchIds(filter);
    whole.current = set;
    set.then(
      (ids) => whole.current === set && setEligible(ids),
      () => whole.current === set && setEligible(undefined)
    );
  };
  const share: FetchIds = (asked, signal) => (asked.search || !whole.current ? fetchIds(asked, signal) : whole.current);

  const rows = liveStore.getSnapshot().rows;
  return (
    <div className="grid gap-2">
      {open && (
        <p id={noteId} data-testid="picker-scope" className="text-xs text-text-muted">
          {eligible ? `Shows: ${typesOf(eligible, rows, (type) => workflow.type(type).order).join(', ') || 'nothing'}. ${leftOut(rows.size, eligible.length)}.` : 'Checking which items can hold this.'}
        </p>
      )}
      <ItemPicker
        filter={filter}
        label={label}
        exclude={exclude}
        onPick={onPick}
        onCreate={onCreate}
        labels={labels}
        fetchIds={share}
        onOpenChange={onOpenChange}
        disabled={off !== null}
        autoFocus={autoFocus}
        describedBy={open ? noteId : undefined}
      />
      {onClear && (
        <button
          type="button"
          onClick={() => off === null && onClear()}
          aria-disabled={off !== null || undefined}
          title={off ?? undefined}
          aria-label={off ? `Clear parent. ${off}` : undefined}
          className="justify-self-start rounded-sm text-xs underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-70 aria-disabled:no-underline"
        >
          Clear parent
        </button>
      )}
    </div>
  );
}
