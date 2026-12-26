import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { Text } from '@/components/ui/text';
import type { ItemFilter } from '@/graphql/writes/generated';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { liveStore } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { ItemPicker } from './item-picker';
import { leftOut, typesOf } from './model';

/** Who the parent is for: these items (one or many), or a new item of this type. */
export type ParentFor = { items: string | readonly string[] } | { type: string };

export type ParentPickerProps = {
  /** The items the parent is for, or the type of a new item. */
  parentFor: ParentFor;
  /** The visible name of the field. */
  label: string;
  /** IDs to leave out, such as the present parent. */
  exclude?: readonly string[];
  /** A pick: the ID of the new parent. */
  onPick: (id: string) => void;
  /**
   * With this, a typed text that names no item can be created as the new parent, of the type that comes first among the eligible ones;
   * the picker offers `Create “<text>” as <type>`.
   */
  onCreate?: (title: string, type: string) => void;
  /** The list opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Replaces the query (a story answers it). */
  fetchIds?: FetchIds;
  /** Focuses the input when the picker mounts, for one opened on request. */
  autoFocus?: boolean;
  /** Asks for the eligible set on mount and says what is left out at once, not only while the list is open: nothing moves on typing. */
  noteAtOnce?: boolean;
  /** The list opens below this element instead of the input, so it covers nothing between them. */
  popupAnchor?: RefObject<HTMLElement | null>;
};

const filterOf = (parentFor: ParentFor): ItemFilter =>
  'items' in parentFor ? { eligibleParentFor: typeof parentFor.items === 'string' ? [parentFor.items] : [...parentFor.items] } : { eligibleParentForType: parentFor.type };

/**
 * An `ItemPicker` of the items that may hold the given ones (the server's `eligibleParentFor`). When the list opens it asks the server once
 * for the whole eligible set and says what the list shows and how many live items it leaves out, so a person who misses an item sees why;
 * that answer also serves the list while no text is typed. The note is the description of the input, so a screen reader hears it while
 * the list hides the rest of the page.
 */
export function ParentPicker({ parentFor, label, exclude, onPick, onCreate, onOpenChange, fetchIds = fetchItemIds, autoFocus, noteAtOnce = false, popupAnchor }: ParentPickerProps) {
  const workflow = useWorkflow();
  const filter = useMemo(() => filterOf(parentFor), [parentFor]);
  const [eligible, setEligible] = useState<readonly string[] | undefined>();
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const whole = useRef<Promise<readonly string[]> | undefined>(undefined);

  const ask = () => {
    const set = fetchIds(filter);
    whole.current = set;
    set.then(
      (ids) => whole.current === set && setEligible(ids),
      () => whole.current === set && setEligible(undefined)
    );
  };
  useEffect(() => {
    if (noteAtOnce) ask();
  }, [noteAtOnce, filter]);
  const openChange = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
    if (next) ask();
  };
  const share: FetchIds = (asked, signal) => (asked.search || !whole.current ? fetchIds(asked, signal) : whole.current);

  const rows = liveStore.getSnapshot().rows;
  const types = eligible && typesOf(eligible, rows, (type) => workflow.type(type).order);
  const made = types?.[0];
  const held = !('items' in parentFor) ? 0 : typeof parentFor.items === 'string' ? 1 : parentFor.items.length;
  const noted = noteAtOnce || open;
  return (
    <div className="grid w-full gap-2">
      {noted && (
        // With the note at once it keeps the room of its full text, so the field under it stays where it is when the answer arrives.
        <div className={noteAtOnce ? 'min-h-12' : undefined}>
          <Text variant="meta" id={noteId} data-testid="picker-scope">
            {types ? `Shows: ${types.join(', ') || 'nothing'}. ${leftOut(rows.size, eligible!.length, held)}.` : 'Checking which items can hold this.'}
          </Text>
        </div>
      )}
      <ItemPicker
        filter={filter}
        label={label}
        exclude={exclude}
        onPick={onPick}
        onCreate={onCreate && made ? (title) => onCreate(title, made) : undefined}
        labels={made ? { create: (title) => `Create “${title}” as ${made}` } : undefined}
        fetchIds={share}
        onOpenChange={openChange}
        autoFocus={autoFocus}
        describedBy={noted ? noteId : undefined}
        popupAnchor={popupAnchor}
      />
    </div>
  );
}
