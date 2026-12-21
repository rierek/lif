import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { settledBy } from '@/lib/item-write';
import type { ItemPatch } from '@/lib/live-store';
import { mutator } from '@/lib/mutator';
import { itemWriter, useItemWrite, type ItemWrite } from '@/lib/use-item-write';

/** A parent the form creates on Save: the title the person typed and the first eligible type. */
export interface NewParent {
  title: string;
  type: string;
}

export interface ItemEdit {
  /** The write state of the item and its actions (the status menu writes through it at once). */
  write: ItemWrite;
  /** The form holds a change that is not saved. */
  dirty: boolean;
  /** The parent the form creates on Save, or `null`. */
  newParent: NewParent | null;
  /** A save runs. */
  saving: boolean;
  /** The server refused the save or the new parent: its message; the form stays with the person's changes (owner decision: a form keeps them, j5m4-5). */
  error: string | null;
  /** "Discard changes?" is asked, and what closes after Discard: the form, the form and the drawer, or the form and then the held navigation. */
  asking: 'form' | 'sheet' | 'navigation' | null;
  /** One change of a field: it goes into the draft of the item, nothing is sent. */
  change: (patch: ItemPatch) => void;
  /** Pick a new parent that Save creates. */
  createParent: (title: string, type: string) => void;
  /** Writes every change as one patch with one `ifMatch`; the form closes unless the server refused it (the changes stay) or it conflicts. */
  save: () => Promise<void>;
  /** Cancel or Escape: with changes it asks first. */
  cancel: () => void;
  /** The drawer's Close while the form is open: with changes it asks first, then closes both. */
  closeSheet: () => void;
  /** Discard: the changes go, and what was asked to close closes. */
  discard: () => void;
  /** Keep editing: the question goes, the changes stay. */
  keep: () => void;
  /** The conflict banner's Keep mine: the change overwrites the file; the form closes when it is saved. */
  keepMine: () => Promise<void>;
  /** The conflict banner's Reload: the change goes, the stored values show, the form closes. */
  reload: () => void;
  /** Dismiss of a refused write or of an item that left the list. */
  dismiss: () => void;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
/** The open items of a location (`?item=`), as one text to compare. */
const openItems = (search: string) => new URLSearchParams(search).getAll('item').join('\n');

/**
 * The edit session of one item in its drawer (owner pick D). The form's changes go into the item writer's draft as the person makes them,
 * so a foreign change meanwhile shows the conflict banner; Save sends them as one write. A form that closes any other way than Save, Keep mine
 * or Discard (another item opens, the drawer goes) drops its change, so no later write carries it.
 */
export function useItemEdit(id: string, editing: boolean, onEditingChange: (editing: boolean) => void, onCloseSheet: () => void): ItemEdit {
  const write = useItemWrite(id);
  const [newParent, setNewParent] = useState<NewParent | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'form' | 'sheet' | null>(null);
  const kept = useRef(false);
  const dirty = editing && (newParent !== null || (write.row !== undefined && !settledBy(write.row, write.pending)));
  // A navigation inside the app that changes the open items (Back, another item, a close from the list) waits for the same question;
  // closing the tab asks the browser's own. `holding` reads the last render: a Discard or Save lets the next navigation through.
  const holding = useRef(false);
  holding.current = dirty;
  // The history's own blocker, not `useBlocker`: that hook would put its code into the first load. `answer` settles a held navigation.
  const { history } = useRouter();
  const [answer, setAnswer] = useState<((go: boolean) => void) | null>(null);
  useEffect(
    () =>
      history.block({
        blockerFn: ({ currentLocation, nextLocation }) =>
          holding.current && openItems(currentLocation.search) !== openItems(nextLocation.search)
            ? new Promise<boolean>((resolve) =>
                setAnswer(() => (go: boolean) => {
                  setAnswer(null);
                  resolve(!go); // true holds the navigation
                })
              )
            : false,
        enableBeforeUnload: () => holding.current
      }),
    [history]
  );

  useEffect(() => {
    if (!editing) return;
    kept.current = false;
    return () => {
      if (!kept.current) itemWriter.dismiss(id);
    };
  }, [editing, id]);

  const leave = (keepChange: boolean) => {
    kept.current = keepChange;
    holding.current = false;
    if (!keepChange) write.reload();
    setNewParent(null);
    setError(null);
    setAsking(null);
    onEditingChange(false);
  };
  // After a write the view says whether it went through: a conflict or a refusal keeps the form.
  const landed = () => !['conflict', 'failed'].includes(itemWriter.view(id).state);

  return {
    write,
    dirty,
    newParent,
    saving,
    error,
    asking: asking ?? (answer ? 'navigation' : null),
    change(patch) {
      if (patch.parent !== undefined) setNewParent(null);
      write.edit(patch);
    },
    createParent: (title, type) => setNewParent({ title, type }),
    async save() {
      if (saving) return;
      setSaving(true);
      setError(null);
      let created: string | undefined;
      try {
        const title = write.pending.title?.trim();
        if (title !== undefined) {
          if (title === write.row?.title) write.drop(['title']);
          else write.edit({ title });
        }
        if (newParent) {
          const made = await mutator.createItem(newParent);
          created = `The new parent “${newParent.title}” (${made.id}) was created, but the change was not saved: `;
          setNewParent(null);
          write.edit({ parent: made.id });
        }
        kept.current = true;
        await write.save({ keepOnRefusal: true });
        if (landed()) leave(true);
        else kept.current = false;
      } catch (failure) {
        kept.current = false;
        setError((created ?? '') + messageOf(failure));
      } finally {
        setSaving(false);
      }
    },
    cancel: () => (dirty ? setAsking('form') : leave(false)),
    closeSheet() {
      if (dirty) setAsking('sheet');
      else {
        leave(false);
        onCloseSheet();
      }
    },
    discard() {
      const sheet = asking === 'sheet';
      leave(false);
      if (sheet) onCloseSheet();
      else answer?.(true);
    },
    keep() {
      setAsking(null);
      answer?.(false);
    },
    async keepMine() {
      kept.current = true;
      await write.keepMine();
      if (!landed()) kept.current = false;
      else if (editing) leave(true);
    },
    reload() {
      write.reload();
      if (editing) leave(false);
    },
    dismiss() {
      write.dismiss();
      if (editing && write.view.state === 'gone') leave(false);
    }
  };
}
