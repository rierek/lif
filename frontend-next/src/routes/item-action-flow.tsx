import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Placement } from '@/graphql/writes/generated';
import { ItemCloseDialog } from '@/components/item-detail/item-close-dialog';
import { ItemDeleteDialog } from '@/components/item-detail/item-delete-dialog';
import { TrashNotice } from '@/components/trash/trash-notice';
import { Toast } from '@/components/ui/toast';
import { focusReturn } from '@/lib/focus-back';
import { keepSaid, type KeptSaid } from '@/lib/kept-said';
import { heldBack } from '@/lib/held-back';
import { archiveItems, moveItem, unarchiveItem, type Said, type Shows } from '@/lib/item-commands';
import { orderConfig } from '@/lib/order';
import { roadmapApart } from '@/lib/roadmap';
import { liveStore } from '@/lib/live-store';
import { shortTitle } from '@/lib/palette';
import { useSnapshot } from '@/lib/use-items';
import { openStep } from '@/lib/use-item-sheet';
import { focusList, willLeave } from '@/lib/use-return-focus';
import { readPage, searchToView } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';

/**
 * One ask of the page: a menu (a row's or the drawer's), a button of the drawer or a row of the palette wants something done with
 * items. Complete, Scrap and Delete open their dialog; Archive, Unarchive and the moves write at once. A new object per ask, also for the same item.
 */
export type ItemAsk = {
  opener: HTMLElement | null;
  /** After Complete or Scrap: say what was done, for a finding of the Problems page. The item menus show it on the row. */
  announce?: boolean;
} & (
  /** `onEnd` hears how the Complete or Scrap dialog closed: with the item closed, or not. */
  | { kind: 'complete' | 'scrap' | 'delete'; id: string; onEnd?: (done: boolean) => void }
  /** `onEnd` hears whether the items left for the archive; `ran`: the flow has taken the request up. */
  | { kind: 'archive'; ids: readonly string[]; onEnd?: (done: boolean) => void; ran?: boolean }
  | { kind: 'unarchive'; id: string; title?: string }
  | { kind: 'place'; id: string; position: Placement }
  | { kind: 'unparent'; id: string }
  // A fix of the Problems page: the page brings the command and moves the focus itself, as its row leaves with the next report.
  | { kind: 'fix'; ids: readonly string[]; command: () => Promise<Said> }
  // The message of the page that was left, shown again with its Undo.
  | ({ kind: 'said' } & KeptSaid)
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

/** For a command whose asker returns the focus itself. */
const NO_FOCUS: ReturnType<typeof focusReturn> = { title: () => undefined, back: () => 0, onBoard: false };

/**
 * What follows an ask of an item menu. Complete and Scrap: their dialog, then the focus goes back to the menu button (or to the list when the
 * row moved). Delete: the dialog names what the delete changes and does it, then the message offers Undo and the focus goes to the list.
 * Archive closes the sheet of the item as Delete does, Unarchive and the moves leave it open; all say what happened and offer Undo.
 * The items page loads it on the first ask and keeps it mounted after it, so the message outlives the dialog.
 */
export default function ItemActionFlow({ ask, path, onKeep, onItemOff }: ItemActionFlowProps) {
  const { rows } = useSnapshot();
  const workflow = useWorkflow();
  const router = useRouter();
  const [open, setOpen] = useState<ItemAsk | null>(ask);
  // `count` numbers the deletes: the message of a second delete of the same item (after an Undo) is a new message with a new time.
  type Trashed = ComponentProps<typeof TrashNotice>['item'];
  const [trashed, setTrashed] = useState<(Trashed & { count: number }) | null>(null);
  const afterDelete = useRef<{ id: string; drawer: boolean; focus: ReturnType<typeof focusReturn> } | null>(null);

  const [seen, setSeen] = useState(ask);
  if (seen !== ask) {
    setSeen(ask);
    setOpen(ask);
  }

  /**
   * The list of children of the parent is on screen (a folded or covered step draws none), or the view is the Roadmap without a sort and
   * draws the item on another row than before.
   */
  const showsOrder: Shows = (moved, passed) => {
    if (moved.parentId && document.querySelector(`[data-of="${CSS.escape(moved.parentId)}"]`)) return true;
    const { pathname, search: raw } = router.state.location;
    const search = raw as Parameters<typeof readPage>[0];
    // The Archive is one list, whatever view its address names.
    if (pathname.endsWith('/archive') || readPage(search).view !== 'roadmap' || searchToView(search).sort.length > 0) return false;
    const apart = roadmapApart(liveStore.getSnapshot().rows, workflow);
    return passed.length === 0 || passed.some((other) => !apart(moved, other));
  };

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
  const deleted = (item: Trashed) => {
    setOpen(null);
    setTrashed((last) => ({ ...item, count: (last?.count ?? 0) + 1 }));
    // The focus moves once the row has left the list: into the drawer that stays (that of a child's parent too), else to the list.
    const stay = closeSheetOf([item.id]);
    afterDelete.current = { id: item.id, drawer: stay < 0 ? path.length > 0 : stay > 0, focus: focusReturn(ask.opener) };
  };
  useEffect(() => {
    const gone = afterDelete.current;
    if (gone !== null && !rows.has(gone.id)) {
      afterDelete.current = null;
      gone.focus.back(gone.id, gone.drawer, false);
    }
  }, [rows]);
  const closeNotice = useCallback(() => setTrashed(null), []);
  // A failed Undo whose notice was replaced by another message.
  const [failure, setFailure] = useState<{ id: number; text: string } | null>(null);
  const failed = useCallback((text: string) => setFailure((last) => ({ id: (last?.id ?? 0) + 1, text })), []);

  // What the last command said about `ids`; `count` numbers them, as above.
  const [said, setSaid] = useState<(Said & { ids: readonly string[]; count: number; focus: ReturnType<typeof focusReturn> }) | null>(() =>
    ask.kind === 'said' ? { ...ask.said, ids: ask.ids, count: 1, focus: focusReturn(null) } : null
  );
  const [undoing, setUndoing] = useState(false);
  // The command runs once it has ended on a later render: with the newest path and stack.
  const latest = useRef({ closeSheetOf, path });
  latest.current = { closeSheetOf, path };

  /** Runs a command on `ids`; the menus hold their entries of these items until it has ended. */
  const run = async (ids: readonly string[], focus: ReturnType<typeof focusReturn>, command: () => Promise<Said>) => {
    // An item that was held before keeps its own reason.
    const busy = ids.filter((id) => !heldBack(id));
    busy.forEach((id) => onItemOff?.(id, 'Saving…'));
    try {
      const result = await command();
      setSaid((last) => ({ ...result, ids, focus, count: (last?.count ?? 0) + 1 }));
      return result;
    } finally {
      busy.forEach((id) => onItemOff?.(id, null));
    }
  };
  // "Open archive" leads away from what was done, not from the message and its Undo: where this flow goes with its page, the next
  // page shows them.
  const along = useRef(false);
  const shown = useRef(said);
  shown.current = said;
  useEffect(
    () => () => {
      const last = shown.current;
      if (along.current && last) keepSaid({ said: { message: last.message, detail: last.detail, undo: last.undo }, ids: last.ids });
    },
    []
  );
  const openSaid = (open: NonNullable<Said['open']>) => {
    if ('item' in open) {
      setSaid(null);
      void router.navigate({ to: '.', ...openStep(latest.current.path, open.item) });
      return;
    }
    along.current = true;
    setSaid((last) => last && { ...last, open: undefined });
    void router.navigate({ to: '/archive', state: { reveal: open.reveal } });
  };

  const ran = useRef<ItemAsk>(undefined);
  useEffect(() => {
    if (ask.kind === 'complete' || ask.kind === 'scrap' || ask.kind === 'delete' || ask.kind === 'said' || ran.current === ask) return;
    ran.current = ask;
    if (ask.kind === 'archive') ask.ran = true;
    if (ask.kind === 'fix') {
      // The page that asked moves the focus itself: its row leaves and returns with the report.
      void run(ask.ids, NO_FOCUS, ask.command);
      return;
    }
    const { rows: now } = liveStore.getSnapshot();
    const ids = ask.kind === 'archive' ? ask.ids : [ask.id];
    const command =
      ask.kind === 'archive'
        ? () => archiveItems(ask.ids.flatMap((id) => now.get(id) ?? []))
        : ask.kind === 'unarchive'
          ? () => unarchiveItem(ask.id, ask.title)
          : () => moveItem(ask.id, ask.kind === 'place' ? { position: ask.position } : { parent: null }, orderConfig(workflow), showsOrder);
    const focus = focusReturn(ask.opener);
    // Read before the write: once the server has moved the file, the row is gone.
    willLeave(ids);
    void run(ids, focus, command).then((result) => {
      // A refusal leaves the item, and its sheet, where they are.
      const stay = result.undo !== undefined && ask.kind === 'archive' ? latest.current.closeSheetOf(ids) : -1;
      focus.back(ids[0]!, stay < 0 ? latest.current.path.length > 0 : stay > 0, stay < 0);
      // After `focus.back`: a board that says where its focus goes has the last word.
      if (ask.kind === 'archive') ask.onEnd?.(result.undo !== undefined);
    });
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps -- once per ask

  const undo = async () => {
    if (!said?.undo || undoing) return;
    const id = said.ids[0]!;
    setUndoing(true);
    willLeave(said.ids);
    await run(said.ids, said.focus, said.undo);
    setUndoing(false);
    // The Undo button is gone with this render: to the menu button of the row that is back, else into the drawer that stayed open, else to
    // the row of the item.
    const parent = liveStore.getSnapshot().rows.get(id)?.parentId;
    said.focus.back(id, latest.current.path.includes(id) || (!!parent && latest.current.path.includes(parent)));
  };

  return (
    <>
      {open?.kind === 'delete' && <ItemDeleteDialog id={open.id} onClose={giveBack(open.id)} onDeleted={deleted} />}
      {(open?.kind === 'complete' || open?.kind === 'scrap') && (
        <ItemCloseDialog
          key={`${open.kind}:${open.id}`}
          id={open.id}
          kind={open.kind}
          onClose={() => {
            open.onEnd?.(false);
            giveBack(open.id)();
          }}
          onDone={() => {
            open.onEnd?.(true);
            const message = `${open.kind === 'complete' ? 'Completed' : 'Scrapped'} “${shortTitle(rows.get(open.id)?.title ?? open.id)}”.`;
            if (open.announce) setSaid((last) => ({ message, ids: [open.id], count: (last?.count ?? 0) + 1, focus: NO_FOCUS }));
            giveBack(open.id)();
          }}
        />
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
