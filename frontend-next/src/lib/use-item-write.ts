import { useMemo, useSyncExternalStore } from 'react';
import { applyPatch, createItemWriter, type WriteView } from '@/lib/item-write';
import { liveStore, type ItemPatch, type Row } from '@/lib/live-store';
import { mutator } from '@/lib/mutator';
import { useConnectionState, useItem } from '@/lib/use-items';

/** The one writer of the app: every field edit of every item goes through it. */
export const itemWriter = createItemWriter({ store: liveStore, mutator });

/** Why the edit controls are off, or `null`. */
export type DisabledReason = 'read-only' | 'stale' | 'not-live' | 'conflict' | null;

export interface ItemWrite {
  view: WriteView;
  /** The stored row; `undefined` when the item is not in the live store. */
  row: Row | undefined;
  /** The row as it will look once the pending change is written: show this. */
  shown: Row | undefined;
  disabledReason: DisabledReason;
  edit: (patch: ItemPatch) => void;
  save: () => Promise<void>;
  write: (patch: ItemPatch) => Promise<void>;
  reload: () => void;
  drop: (keys: readonly (keyof ItemPatch)[]) => void;
  keepMine: () => Promise<void>;
  dismiss: () => void;
}

/** The write state of one item, and the actions on it. */
export function useItemWrite(id: string): ItemWrite {
  const view = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.view(id));
  const pending = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.pending(id));
  const row = useItem(id);
  const connection = useConnectionState();
  const shown = useMemo(() => row && applyPatch(row, pending), [row, pending]);
  const disabledReason: DisabledReason = !row ? 'not-live' : connection !== 'live' ? connection : view.state === 'conflict' ? 'conflict' : null;
  const actions = useMemo(
    () => ({
      edit: (patch: ItemPatch) => itemWriter.edit(id, patch),
      save: () => itemWriter.save(id),
      write: (patch: ItemPatch) => itemWriter.write(id, patch),
      reload: () => itemWriter.reload(id),
      drop: (keys: readonly (keyof ItemPatch)[]) => itemWriter.drop(id, keys),
      keepMine: () => itemWriter.keepMine(id),
      dismiss: () => itemWriter.dismiss(id)
    }),
    [id]
  );
  return { view, row, shown, disabledReason, ...actions };
}
