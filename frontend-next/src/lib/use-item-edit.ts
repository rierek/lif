import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ItemPatch } from '@/lib/live-store';
import { NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { itemWriter, useItemWrite, type ItemWrite } from '@/lib/use-item-write';

/** A parent the form creates on Save: the title the person typed and the first eligible type. */
export interface NewParent {
  title: string;
  type: string;
}

export interface ItemEdit {
  /** The form of the item is open. */
  editing: boolean;
  /** The write state of the item and its actions (the status menu writes through it at once). */
  write: ItemWrite;
  /** The form holds a change that is not saved. */
  dirty: boolean;
  /** The parent the form creates on Save, or `null`. */
  newParent: NewParent | null;
  /** The extra keys added to this form, in order; one without a value is only here, not in the draft. */
  added: readonly string[];
  /** The extra keys: a new one, a typed value (`stored` is the text on disk, `undefined` for a new key), ✕ and its Undo. */
  extra: {
    add: (key: string) => void;
    set: (key: string, value: string, stored: string | undefined) => void;
    remove: (key: string, stored: boolean) => void;
    keep: (key: string, stored: string | undefined) => void;
  };
  /** A save runs. */
  saving: boolean;
  /** A way out waits for the write that runs. */
  leaving: boolean;
  /** The last save got no answer: it may have been written (`error` says so). */
  unanswered: boolean;
  /** A save that keeps the form open went through, and nothing changed since. */
  saved: boolean;
  /** Counts up when the message above the fields is to be seen and focused: the person's own save ended there, or they asked. */
  attention: number;
  /** The server refused the save or the new parent: its message; the form stays with the person's changes (owner decision: a form keeps them, j5m4-5). */
  error: string | null;
  /** "Discard changes?" is asked, and what closes after Discard: the form, the form and the drawer, or the form and then the held navigation. */
  asking: 'form' | 'sheet' | 'navigation' | null;
  /** One change of a field: it goes into the draft of the item, nothing is sent. */
  change: (patch: ItemPatch) => void;
  /** Pick a new parent that Save creates. */
  createParent: (title: string, type: string) => void;
  /**
   * Writes every change as one patch with one `ifMatch`; the form closes unless the server refused it (the changes stay), it conflicts,
   * something was typed while it ran, or `stay` keeps the form open.
   */
  save: (stay?: boolean) => Promise<void>;
  /** "Show message" of the state line. */
  showMessage: () => void;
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
 * The edit session of one item in its drawer (owner pick D). A host that stays mounted while the sheets mount anew (another layout) calls
 * it, for the item of the top step; with another item it starts over. The form's changes go into the item writer's draft as the person makes them,
 * so a foreign change meanwhile shows the conflict banner; Save sends them as one write. A form that closes any other way than Save, Keep mine
 * or Discard (another item opens, the drawer goes) drops its change, so no later write carries it.
 */
export function useItemEdit(id: string, editing: boolean, onEditingChange: (editing: boolean) => void, drawer: { close: () => void; stayed: () => void }): ItemEdit {
  const write = useItemWrite(id);
  const [newParent, setNewParent] = useState<NewParent | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [asking, setAsking] = useState<'form' | 'sheet' | null>(null);
  const [saved, setSaved] = useState(false);
  const [attention, setAttention] = useState(0);
  const [added, setAdded] = useState<readonly string[]>([]);
  // The typed values of removed keys, for their Undo.
  const removed = useRef(new Map<string, string>());
  const [owner, setOwner] = useState(id);
  if (owner !== id) {
    setOwner(id);
    setNewParent(null);
    setSaving(false);
    setError(null);
    setUnanswered(false);
    setLeaving(false);
    setAsking(null);
    setSaved(false);
    setAdded([]);
    removed.current = new Map();
  }
  const item = useRef(id);
  // A write of the form that runs; it answers whether nothing is left to write. Every way out waits for it, since what is on
  // its way cannot be discarded: after a success the way goes on, after a refusal the form stays with the message.
  const running = useRef<Promise<boolean> | null>(null);
  if (item.current !== id) running.current = null;
  item.current = id;
  const host = useRef(drawer);
  host.current = drawer;
  // The person's changes, counted: a save that returns knows whether something came after it.
  const changes = useRef(0);
  const kept = useRef(false);
  const unsaved = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.unsaved(id));
  // `unsaved` also holds for an item that left the list: the typed text is still in the draft, so leaving still asks.
  const dirty = editing && (newParent !== null || unsaved);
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
        blockerFn: ({ currentLocation, nextLocation }) => {
          if (!holding.current || openItems(currentLocation.search) === openItems(nextLocation.search)) return false;
          // `true` holds the navigation.
          if (running.current) {
            setLeaving(true);
            return running.current.then((done) => {
              if (!done) host.current.stayed();
              return !done;
            });
          }
          return new Promise<boolean>((resolve) =>
            setAnswer(() => (go: boolean) => {
              setAnswer(null);
              resolve(!go);
            })
          );
        },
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
    setUnanswered(false);
    setAsking(null);
    setSaved(false);
    setAdded([]);
    removed.current.clear();
    onEditingChange(false);
  };
  const touch = () => {
    changes.current += 1;
    setSaved(false);
  };
  // Takes the change of an extra key out. While a write runs, which may hold another value, the stored one is written back instead.
  const unchange = (key: string, stored: string | undefined) => {
    if (stored !== undefined && itemWriter.view(id).state === 'saving') write.edit({ setExtra: [{ key, value: stored }] });
    else write.forgetExtra(key);
  };
  const extra: ItemEdit['extra'] = {
    add(key) {
      touch();
      setAdded((keys) => (keys.includes(key) ? keys : [...keys, key]));
    },
    set(key, value, stored) {
      touch();
      // Back to what is stored, or a new key emptied: nothing to write.
      if (value === stored || (stored === undefined && value === '')) unchange(key, stored);
      else write.edit({ setExtra: [{ key, value }] });
    },
    remove(key, stored) {
      touch();
      setAdded((keys) => keys.filter((other) => other !== key));
      if (!stored) return write.forgetExtra(key);
      const typed = write.pending.setExtra?.find((entry) => entry.key === key)?.value;
      if (typed !== undefined) removed.current.set(key, typed);
      write.edit({ unsetExtra: [key] });
    },
    keep(key, stored) {
      touch();
      const typed = removed.current.get(key);
      removed.current.delete(key);
      if (typed !== undefined && typed !== stored) write.edit({ setExtra: [{ key, value: typed }] });
      else unchange(key, stored);
    }
  };
  // After a write the view says whether it went through: a conflict or a refusal keeps the form.
  const landed = () => !['conflict', 'failed'].includes(itemWriter.view(id).state);
  const track = async (job: Promise<boolean>) => {
    running.current = job;
    await job;
    if (running.current !== job) return;
    running.current = null;
    setLeaving(false);
  };
  /** With a write running, `then` waits for it and happens when nothing is left to write; says whether one runs. */
  const afterWrite = (then: () => void) => {
    if (!running.current) return false;
    setLeaving(true);
    void running.current.then((done) => {
      if (done && item.current === id) then();
    });
    return true;
  };
  /** The one write of the form; it answers whether nothing is left to write. */
  const send = async (stay: boolean): Promise<boolean> => {
    setSaving(true);
    setSaved(false);
    setError(null);
    setUnanswered(false);
    const sent = changes.current;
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
      const keys = write.pending.setExtra?.map((entry) => entry.key) ?? [];
      kept.current = true;
      await write.save({ keepOnRefusal: true });
      // Another item took the session meanwhile (Discard, then the navigation): this answer is not its.
      if (item.current !== id) return false;
      if (!landed()) {
        kept.current = false;
        setAttention((n) => n + 1);
        return false;
      }
      setAdded((all) => all.filter((key) => !keys.includes(key))); // stored keys now
      if (stay || changes.current !== sent) {
        kept.current = false;
        setSaved(changes.current === sent);
      } else leave(true);
      return changes.current === sent;
    } catch (failure) {
      if (item.current !== id) return false;
      kept.current = false;
      setError((created ?? '') + messageOf(failure));
      setUnanswered(failure instanceof NoAnswerError);
      setAttention((n) => n + 1);
      return false;
    } finally {
      setSaving(false);
    }
  };

  return {
    editing,
    write,
    dirty,
    newParent,
    added,
    extra,
    saving,
    leaving,
    unanswered,
    saved,
    attention,
    error,
    asking: asking ?? (answer ? 'navigation' : null),
    change(patch) {
      touch();
      if (patch.parent !== undefined) setNewParent(null);
      write.edit(patch);
    },
    createParent(title, type) {
      touch();
      setNewParent({ title, type });
    },
    showMessage: () => setAttention((n) => n + 1),
    async save(stay = false) {
      // A question stands, a write runs, or there is nothing to write and the form stays: nothing to do, nothing to call saved.
      if (saving || running.current || asking || answer || (stay && !dirty)) return;
      await track(send(stay));
    },
    cancel() {
      if (afterWrite(() => leave(true))) return;
      if (dirty) setAsking('form');
      else leave(false);
    },
    closeSheet() {
      const both = () => {
        leave(true);
        drawer.close();
      };
      if (afterWrite(both)) return;
      if (dirty) setAsking('sheet');
      else {
        leave(false);
        drawer.close();
      }
    },
    discard() {
      const sheet = asking === 'sheet';
      leave(false);
      if (sheet) drawer.close();
      else answer?.(true);
    },
    keep() {
      setAsking(null);
      if (!answer) return;
      answer(false);
      drawer.stayed();
    },
    async keepMine() {
      if (running.current) return;
      await track(
        (async () => {
          kept.current = true;
          await write.keepMine();
          if (!landed()) {
            kept.current = false;
            return false;
          }
          if (editing) leave(true);
          return true;
        })()
      );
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
