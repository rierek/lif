import { useCallback, useEffect, useRef, useState } from 'react';
import { ItemCloseDialog } from '@/components/item-detail/item-close-dialog';
import { ItemDeleteDialog } from '@/components/item-detail/item-delete-dialog';
import { TrashNotice } from '@/components/trash/trash-notice';
import { Toast } from '@/components/ui/toast';
import { useSnapshot } from '@/lib/use-items';
import { focusList } from '@/lib/use-return-focus';

/** One ask of the page: a menu (a row's or the drawer's) wants `id` completed, scrapped or deleted. A new object per ask, also for the same item. */
export type ItemAsk = { kind: 'complete' | 'scrap' | 'delete'; id: string; opener: HTMLElement | null };

type ItemActionFlowProps = {
  ask: ItemAsk;
  /** The open items of the side sheets, to close the sheet of a deleted item. */
  path: readonly string[];
  /** Keep the first `count` steps of the stack. */
  onKeep: (count: number) => void;
};

/**
 * What follows an ask of an item menu. Complete and Scrap: their dialog, then the focus goes back to the menu button (or to the list when the
 * row moved). Delete: the dialog names what the delete changes and does it, then the message offers Undo and the focus goes to the list.
 * The items page loads it on the first ask and keeps it mounted after it, so the message outlives the dialog.
 */
export default function ItemActionFlow({ ask, path, onKeep }: ItemActionFlowProps) {
  const { rows } = useSnapshot();
  const [open, setOpen] = useState<ItemAsk | null>(ask);
  // `count` numbers the deletes: the message of a second delete of the same item (after an Undo) is a new message with a new time.
  const [trashed, setTrashed] = useState<{ id: string; title: string; count: number } | null>(null);
  const afterDelete = useRef<string | null>(null);

  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    setOpen(ask);
  }

  // The menu is still open: its button marks itself, and gets the focus back when the dialog closes. A row that moved (a completed item
  // goes to its section) has a new button: the focus goes to the row.
  const giveBack = () => {
    setOpen(null);
    requestAnimationFrame(() => (ask.opener?.isConnected ? ask.opener.focus() : focusList(ask.id)));
  };
  const deleted = (item: { id: string; title: string }) => {
    setOpen(null);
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
  // A failed Undo whose notice was replaced by another message.
  const [failure, setFailure] = useState<{ id: number; text: string } | null>(null);
  const failed = useCallback((text: string) => setFailure((last) => ({ id: (last?.id ?? 0) + 1, text })), []);

  return (
    <>
      {open?.kind === 'delete' && <ItemDeleteDialog id={open.id} onClose={giveBack} onDeleted={deleted} />}
      {open && open.kind !== 'delete' && <ItemCloseDialog key={`${open.kind}:${open.id}`} id={open.id} kind={open.kind} onClose={giveBack} onDone={giveBack} />}
      {trashed && <TrashNotice key={trashed.count} item={trashed} onClose={closeNotice} onFailed={failed} />}
      {failure && <Toast key={failure.id} message={failure.text} waits="first" onDismiss={() => setFailure(null)} />}
    </>
  );
}
