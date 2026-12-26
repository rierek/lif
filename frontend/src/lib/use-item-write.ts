import { useMemo, useSyncExternalStore } from 'react';
import { WRITES_OFF } from '@/lib/connection';
import { applyPatch, createItemWriter, type SaveOptions, type WriteView } from '@/lib/item-write';
import { liveStore, type ItemPatch, type Row } from '@/lib/live-store';
import { mutator } from '@/lib/mutator';
import { useConnectionState, useItem } from '@/lib/use-items';

/** The one writer of the app: every field edit of every item goes through it. */
export const itemWriter = createItemWriter({ store: liveStore, mutator });

/** Why the edit controls are off, or `null`. */
export type DisabledReason = 'read-only' | 'stale' | 'not-live' | 'conflict' | 'waiting' | null;

/** The one text per reason: the tooltip and description of a control that is off. The connection texts are those of the indicator. */
export const DISABLED_TEXT: Record<Exclude<DisabledReason, null>, string> = {
  ...WRITES_OFF,
  'not-live': 'This item is not in the list, so it cannot be changed here.',
  conflict: 'This item changed on disk. Choose Reload or Keep mine first.',
  waiting: 'Still waiting for the server.'
};

export interface ItemWrite {
  view: WriteView;
  /** The stored row; `undefined` when the item is not in the live store. */
  row: Row | undefined;
  /** The row as it will look once the pending change is written: show this. */
  shown: Row | undefined;
  /** The change on top of the row: what the server holds and the row lacks yet, and the draft. */
  pending: ItemPatch;
  disabledReason: DisabledReason;
  edit: (patch: ItemPatch) => void;
  /** The writes answer the version of the file they made, or nothing when it did not go through. */
  save: (options?: SaveOptions) => Promise<string | undefined>;
  write: (patch: ItemPatch) => Promise<string | undefined>;
  reload: () => void;
  drop: (keys: readonly (keyof ItemPatch)[]) => void;
  forgetExtra: (key: string) => void;
  keepMine: (options?: SaveOptions) => Promise<string | undefined>;
  dismiss: () => void;
}

/** The write state of one item, and the actions on it. */
export function useItemWrite(id: string): ItemWrite {
  const view = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.view(id));
  const pending = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.pending(id));
  const row = useItem(id);
  const connection = useConnectionState();
  const shown = useMemo(() => row && applyPatch(row, pending), [row, pending]);
  const disabledReason: DisabledReason = !row
    ? 'not-live'
    : connection !== 'live'
      ? connection
      : view.state === 'conflict'
        ? 'conflict'
        : view.state === 'saving' && view.left
          ? 'waiting'
          : null;
  const actions = useMemo(
    () => ({
      edit: (patch: ItemPatch) => itemWriter.edit(id, patch),
      save: (options?: SaveOptions) => itemWriter.save(id, options),
      write: (patch: ItemPatch) => itemWriter.write(id, patch),
      reload: () => itemWriter.reload(id),
      drop: (keys: readonly (keyof ItemPatch)[]) => itemWriter.drop(id, keys),
      forgetExtra: (key: string) => itemWriter.forgetExtra(id, key),
      keepMine: (options?: SaveOptions) => itemWriter.keepMine(id, options),
      dismiss: () => itemWriter.dismiss(id)
    }),
    [id]
  );
  return { view, row, shown, pending, disabledReason, ...actions };
}
