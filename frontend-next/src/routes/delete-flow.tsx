import { useCallback, useEffect, useRef, useState } from 'react';
import { ItemDeleteDialog } from '@/components/item-detail/item-delete-dialog';
import { TrashNotice } from '@/components/trash/trash-notice';
import { useSnapshot } from '@/lib/use-items';
import { focusList } from '@/lib/use-return-focus';

/** One ask of the page: a menu (a row's or the drawer's) wants `id` deleted. A new object per ask, also for the same item. */
export type DeleteAsk = { id: string; opener: HTMLElement | null };

type DeleteFlowProps = {
  ask: DeleteAsk;
  /** The open items of the side sheets, to close the sheet of a deleted item. */
  path: readonly string[];
  /** Keep the first `count` steps of the stack. */
  onKeep: (count: number) => void;
};

/**
 * What follows a delete ask: the dialog names what the delete changes and does it, then the message offers Undo and the focus goes to the
 * list. The items page loads it on the first ask and keeps it mounted after it, so the message outlives the dialog.
 */
export default function DeleteFlow({ ask, path, onKeep }: DeleteFlowProps) {
  const { rows } = useSnapshot();
  const [deleting, setDeleting] = useState<string | null>(ask.id);
  // `count` numbers the deletes: the message of a second delete of the same item (after an Undo) is a new message with a new time.
  const [trashed, setTrashed] = useState<{ id: string; title: string; count: number } | null>(null);
  const afterDelete = useRef<string | null>(null);

  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    setDeleting(ask.id);
  }

  const closeDelete = () => {
    setDeleting(null);
    // The menu is still open: its button marks itself, and gets the focus back when Cancel closes the dialog.
    requestAnimationFrame(() => ask.opener?.focus());
  };
  const deleted = (item: { id: string; title: string }) => {
    setDeleting(null);
    setTrashed((last) => ({ ...item, count: (last?.count ?? 0) + 1 }));
    // The sheet of the item goes with it (with what was opened from it); the focus goes to the list once the row has left it.
    const at = path.indexOf(item.id);
    if (at >= 0) onKeep(at);
    afterDelete.current = item.id;
  };
  useEffect(() => {
    if (afterDelete.current !== null && !rows.has(afterDelete.current)) {
      afterDelete.current = null;
      focusList(null);
    }
  }, [rows]);
  const closeNotice = useCallback(() => setTrashed(null), []);

  return (
    <>
      {deleting !== null && <ItemDeleteDialog id={deleting} onClose={closeDelete} onDeleted={deleted} />}
      {trashed && <TrashNotice key={trashed.count} item={trashed} onClose={closeNotice} />}
    </>
  );
}
