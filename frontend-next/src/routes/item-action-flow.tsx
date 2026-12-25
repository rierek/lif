import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ItemCloseDialog } from '@/components/item-detail/item-close-dialog';
import { ItemDeleteDialog } from '@/components/item-detail/item-delete-dialog';
import { TrashNotice } from '@/components/trash/trash-notice';
import { Toast } from '@/components/ui/toast';
import { heldBack } from '@/lib/held-back';
import { archiveItems, unarchiveItem, type Said } from '@/lib/item-commands';
import { liveStore } from '@/lib/live-store';
import { useSnapshot } from '@/lib/use-items';
import { openStep } from '@/lib/use-item-sheet';
import { focusList, willLeave } from '@/lib/use-return-focus';

/**
 * One ask of the page: a menu (a row's or the drawer's), a button of the drawer or a row of the palette wants something done with
 * items. Complete, Scrap and Delete open their dialog; Archive and Unarchive write at once. A new object per ask, also for the same item.
 */
export type ItemAsk = { opener: HTMLElement | null } & (
  | { kind: 'complete' | 'scrap' | 'delete'; id: string }
  | { kind: 'archive'; ids: readonly string[] }
  | { kind: 'unarchive'; id: string; title?: string }
  // A fix of the Problems page: the page brings the command and moves the focus itself, as its row leaves with the next report.
  | { kind: 'fix'; ids: readonly string[]; command: () => Promise<Said> }
);

type ItemActionFlowProps = {
  ask: ItemAsk;
  /** The open items of the side sheets, to close the sheet of a deleted or archived item. */
  path: readonly string[];
  /** Keep the first `count` steps of the stack. */
  onKeep: (count: number) => void;
  /** A command writes the item (the reason), or has ended (`null`): the menus of the page hold their entries meanwhile. */
  onItemOff?: (id: string, off: string | null) => void;
};

/** The title of the drawer on top, the place for the focus where the button that asked is gone. */
const drawerTitle = () => [...document.querySelectorAll<HTMLElement>('[data-swipe-direction] h2')].at(-1);

/** Once the screen shows what the command did: the focus goes to `opener`, else, with `drawer`, to the open drawer's title, else to the list. */
const focusBack = (id: string, opener: HTMLElement | null, drawer: boolean) =>
  requestAnimationFrame(() => {
    const target = opener?.isConnected ? opener : drawer ? drawerTitle() : undefined;
    if (target) target.focus();
    else focusList(id);
  });

/**
 * What follows an ask of an item menu. Complete and Scrap: their dialog, then the focus goes back to the menu button (or to the list when the
 * row moved). Delete: the dialog names what the delete changes and does it, then the message offers Undo and the focus goes to the list.
 * Archive closes the sheet of the item as Delete does, Unarchive leaves it open; both say what happened and offer Undo.
 * The items page loads it on the first ask and keeps it mounted after it, so the message outlives the dialog.
 */
export default function ItemActionFlow({ ask, path, onKeep, onItemOff }: ItemActionFlowProps) {
  const { rows } = useSnapshot();
  const [open, setOpen] = useState<ItemAsk | null>(ask);
  // `count` numbers the deletes: the message of a second delete of the same item (after an Undo) is a new message with a new time.
  const [trashed, setTrashed] = useState<{ id: string; title: string; count: number } | null>(null);
  const afterDelete = useRef<{ id: string; drawer: boolean } | null>(null);

  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    setOpen(ask);
  }

  // The menu is still open: its button marks itself, and gets the focus back when the dialog closes. A row that moved (a completed item
  // goes to its section) has a new button: the focus goes to the row.
  const giveBack = (id: string) => () => {
    setOpen(null);
    requestAnimationFrame(() => (ask.opener?.isConnected ? ask.opener.focus() : focusList(id)));
  };
  /** The sheet of the item goes (with what was opened from it). Answers how many steps stay, -1 when none of `ids` was open. */
  const closeSheetOf = (ids: readonly string[]) => {
    const at = path.findIndex((id) => ids.includes(id));
    if (at >= 0) onKeep(at);
    return at;
  };
  const deleted = (item: { id: string; title: string }) => {
    setOpen(null);
    setTrashed((last) => ({ ...item, count: (last?.count ?? 0) + 1 }));
    // The focus moves once the row has left the list: into the drawer that stays, else to the list.
    afterDelete.current = { id: item.id, drawer: closeSheetOf([item.id]) > 0 };
  };
  useEffect(() => {
    const gone = afterDelete.current;
    if (gone !== null && !rows.has(gone.id)) {
      afterDelete.current = null;
      if (gone.drawer) focusBack(gone.id, null, true);
      else focusList(null);
    }
  }, [rows]);
  const closeNotice = useCallback(() => setTrashed(null), []);
  // A failed Undo whose notice was replaced by another message.
  const [failure, setFailure] = useState<{ id: number; text: string } | null>(null);
  const failed = useCallback((text: string) => setFailure((last) => ({ id: (last?.id ?? 0) + 1, text })), []);

  // What the last command said about `ids`; `count` numbers them, as above.
  const [said, setSaid] = useState<(Said & { ids: readonly string[]; count: number }) | null>(null);
  const [undoing, setUndoing] = useState(false);
  // The command runs once it has ended on a later render: with the newest path and stack.
  const latest = useRef({ closeSheetOf, path });
  latest.current = { closeSheetOf, path };

  /** Runs a command on `ids`; the menus hold their entries of these items until it has ended. */
  const run = async (ids: readonly string[], command: () => Promise<Said>) => {
    // An item that was held before keeps its own reason.
    const busy = ids.filter((id) => !heldBack(id));
    busy.forEach((id) => onItemOff?.(id, 'Saving…'));
    try {
      const result = await command();
      setSaid((last) => ({ ...result, ids, count: (last?.count ?? 0) + 1 }));
      return result;
    } finally {
      busy.forEach((id) => onItemOff?.(id, null));
    }
  };
  const router = useRouter();
  const openSaid = (open: NonNullable<Said['open']>) => {
    setSaid(null);
    void router.navigate('item' in open ? { to: '.', ...openStep(latest.current.path, open.item) } : { to: '/archive', state: { reveal: open.reveal } });
  };

  const ran = useRef<ItemAsk>(undefined);
  useEffect(() => {
    if ((ask.kind !== 'archive' && ask.kind !== 'unarchive' && ask.kind !== 'fix') || ran.current === ask) return;
    ran.current = ask;
    if (ask.kind === 'fix') {
      void run(ask.ids, ask.command);
      return;
    }
    const { rows: now } = liveStore.getSnapshot();
    const ids = ask.kind === 'archive' ? ask.ids : [ask.id];
    const command = ask.kind === 'archive' ? () => archiveItems(ask.ids.flatMap((id) => now.get(id) ?? [])) : () => unarchiveItem(ask.id, ask.title);
    // Read before the write: once the server has moved the file, the row is gone.
    willLeave(ids);
    void run(ids, command).then((result) => {
      // A refusal leaves the item, and its sheet, where they are.
      const stay = result.undo !== undefined && ask.kind === 'archive' ? latest.current.closeSheetOf(ids) : -1;
      focusBack(ids[0]!, stay < 0 ? ask.opener : null, stay < 0 ? latest.current.path.length > 0 : stay > 0);
    });
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps -- once per ask

  const undo = async () => {
    if (!said?.undo || undoing) return;
    const id = said.ids[0]!;
    setUndoing(true);
    willLeave(said.ids);
    await run(said.ids, said.undo);
    setUndoing(false);
    // The Undo button is gone with this render. On the Problems page there is no list: the title of the page.
    const title = document.querySelector<HTMLElement>('[data-problems] h1');
    if (title) {
      title.tabIndex = -1;
      return title.focus();
    }
    // Into the drawer that stayed open, else to the row of the item.
    focusBack(id, null, latest.current.path.includes(id));
  };

  return (
    <>
      {open?.kind === 'delete' && <ItemDeleteDialog id={open.id} onClose={giveBack(open.id)} onDeleted={deleted} />}
      {(open?.kind === 'complete' || open?.kind === 'scrap') && (
        <ItemCloseDialog key={`${open.kind}:${open.id}`} id={open.id} kind={open.kind} onClose={giveBack(open.id)} onDone={giveBack(open.id)} />
      )}
      {trashed && <TrashNotice key={trashed.count} item={trashed} onClose={closeNotice} onFailed={failed} />}
      {said && (
        <Toast
          key={said.count}
          message={said.message}
          detail={said.detail}
          action={said.open && { label: said.open.label, onClick: () => openSaid(said.open!) }}
          onUndo={said.undo && (() => void undo())}
          undoing={undoing}
          onDismiss={() => setSaid(null)}
        />
      )}
      {failure && <Toast key={failure.id} message={failure.text} waits="first" onDismiss={() => setFailure(null)} />}
    </>
  );
}
