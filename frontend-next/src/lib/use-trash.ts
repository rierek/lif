import { useCallback, useEffect, useState } from 'react';
import { emptyTrash, loadTrash, lostLinksText, restoreItem, type TrashedItem } from '@/lib/trash';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface Trash {
  /** The deleted items, newest first; `null` until the first answer. */
  items: TrashedItem[] | null;
  /** What the last Restore or Empty trash did, in a sentence; `null` before the first. */
  result: string | null;
  /** The IDs whose Restore is on its way: a second press on the same item would fail with "not found". */
  restoring: ReadonlySet<string>;
  /** Brings the item back; the result names the links that could not be put back. */
  restore: (item: TrashedItem) => Promise<void>;
  /** Removes for good what the list held when it was last read: an item deleted since then stays. */
  empty: () => Promise<void>;
}

/** The trash for the Trash page: the list (read from the server, never live), Restore and Empty trash. */
export function useTrash(): Trash {
  const [items, setItems] = useState<TrashedItem[] | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<ReadonlySet<string>>(new Set());

  const reload = useCallback(async () => {
    try {
      setItems(await loadTrash());
    } catch (error) {
      setItems([]);
      setResult(`Could not load the trash: ${messageOf(error)}`);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const restore = async (item: TrashedItem) => {
    setRestoring((ids) => new Set(ids).add(item.id));
    try {
      const { title, lost } = await restoreItem(item.id);
      setResult(lost.length > 0 ? `Restored ${title}. Could not put back ${lostLinksText(lost)}.` : `Restored ${title}.`);
    } catch (error) {
      setResult(`Could not restore ${item.title}: ${messageOf(error)}`);
    }
    await reload();
    setRestoring((ids) => {
      const next = new Set(ids);
      next.delete(item.id);
      return next;
    });
  };

  const empty = async () => {
    // The list is newest first: the cutoff is the newest deletion the person saw.
    const newest = items?.[0]?.deletedAt;
    if (!newest) return;
    try {
      const removed = await emptyTrash(newest);
      setResult(`Removed ${removed} ${removed === 1 ? 'item' : 'items'} for good.`);
    } catch (error) {
      setResult(`Could not empty the trash: ${messageOf(error)}`);
    }
    await reload();
  };

  return { items, result, restoring, restore, empty };
}
