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
  /** The write runs unusually long: the ways out ask instead of waiting. */
  slow: boolean;
  /** What became of a save the person left without its answer, when it was refused; `null` else. */
  late: string | null;
  dismissLate: () => void;
  /** The last save got no answer: it may have been written (`error` says so). */
  unanswered: boolean;
  /** A save that keeps the form open went through, and nothing changed since. */
  saved: boolean;
  /** Counts up when the message above the fields is to be seen and focused: the person's own save ended there, or they asked. */
  attention: number;
  /** The server refused the save or the new parent: its message; the form stays with the person's changes (owner decision: a form keeps them, j5m4-5). */
  error: string | null;
  /**
   * "Discard changes?" is asked, and what closes after Discard: the form, the form and the drawer, or the form and then the held
   * navigation. `unanswered`: "Leave without the answer?" about a write that runs.
   */
  asking: 'form' | 'sheet' | 'navigation' | 'unanswered' | null;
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

/** A way out waits this long for the answer of a write before it asks. */
const ANSWER_MS = 10_000;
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
  const [inFlight, setInFlight] = useState(false);
  const [slow, setSlow] = useState(false);
  // Where the person wants to go once the write that runs has landed.
  const [wanted, setWanted] = useState<'form' | 'sheet' | null>(null);
  const [late, setLate] = useState<string | null>(null);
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
    setInFlight(false);
    setSlow(false);
    setWanted(null);
    setAsking(null);
    setSaved(false);
    setAdded([]);
    removed.current = new Map();
  }
  const item = useRef(id);
  // A write of the form that runs; it answers whether nothing is left to write. Every way out waits for it, since what is on
  // its way cannot be discarded: after a success the way goes on, after a refusal the form stays with the message. A server
  // that does not answer is not waited for: after `ANSWER_MS` the person chooses (`asking` is `unanswered`).
  const running = useRef<Promise<boolean> | null>(null);
  if (item.current !== id) running.current = null;
  item.current = id;
  const host = useRef(drawer);
  host.current = drawer;
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;
  const open = useRef(editing);
  open.current = editing;
  // Counts the writes the person left without an answer: such a write answers to no form.
  const session = useRef(0);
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
          return new Promise<boolean>((resolve) => {
            let held = true;
            const settle = (go: boolean) => {
              if (!held) return;
              held = false;
              setAnswer(null);
              resolve(!go);
            };
            setAnswer(() => settle);
            // A write runs: the step goes once it has landed, and is held when it did not.
            void running.current?.then((done) => {
              if (held && !done) host.current.stayed();
              settle(done);
            });
          });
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
  /** Closes the form, and the drawer when that was asked for. */
  const out = (way: 'form' | 'sheet') => {
    leave(true);
    if (way === 'sheet') drawer.close();
  };
  const track = async (job: Promise<boolean>) => {
    running.current = job;
    setInFlight(true);
    const timer = setTimeout(() => setSlow(true), ANSWER_MS);
    const done = await job;
    clearTimeout(timer);
    if (running.current !== job) return; // left without the answer, or another item
    running.current = null;
    setInFlight(false);
    setSlow(false);
    const way = wantedRef.current;
    setWanted(null);
    if (done && way) out(way);
  };
  /** A write the person left was refused: no form holds its change any more, so it goes and is said. A form open again keeps it. */
  const lateRefusal = (title: string) => {
    const view = itemWriter.view(id);
    const why = view.state === 'conflict' ? 'This item changed on disk; your change was not saved.' : view.state === 'failed' ? view.message : null;
    if (why === null) return;
    if (!open.current) itemWriter.dismiss(id);
    setLate(`“${title}”: ${why}`);
  };
  /** The one write of the form; it answers whether nothing is left to write. */
  const send = async (stay: boolean): Promise<boolean> => {
    const mine = session.current;
    const name = write.row?.title ?? id;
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
        const made = await mutator.createItem(newParent).catch((failure: unknown) => {
          if (!(failure instanceof NoAnswerError)) throw failure;
          // Sending it again could create it twice: the person looks, then picks or creates it.
          setNewParent(null);
          throw new Error(`No answer from the server. “${newParent.title}” may exist already: pick it from the list, or create it again.`);
        });
        created = `The new parent “${newParent.title}” (${made.id}) was created`;
        setNewParent(null);
        write.edit({ parent: made.id });
      }
      const keys = write.pending.setExtra?.map((entry) => entry.key) ?? [];
      kept.current = true;
      await write.save({ keepOnRefusal: true });
      if (session.current !== mine) {
        lateRefusal(name);
        return false;
      }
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
      if (session.current !== mine) {
        if (!open.current) itemWriter.dismiss(id);
        setLate(`“${name}”: ${messageOf(failure)}`);
        return false;
      }
      if (item.current !== id) return false;
      kept.current = false;
      // Without an answer to the save it may have landed: then nothing says that the change was not saved.
      const unknown = failure instanceof NoAnswerError;
      setError((created ? `${created}${unknown ? '. ' : ', but the change was not saved: '}` : '') + messageOf(failure));
      setUnanswered(failure instanceof NoAnswerError);
      setAttention((n) => n + 1);
      return false;
    } finally {
      if (session.current === mine) setSaving(false);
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
    leaving: inFlight && (wanted !== null || answer !== null),
    slow,
    late,
    dismissLate: () => setLate(null),
    unanswered,
    saved,
    attention,
    error,
    asking: inFlight ? (slow && (wanted !== null || answer !== null) ? 'unanswered' : null) : (asking ?? (answer ? 'navigation' : null)),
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
      if (running.current) return setWanted('form');
      if (dirty) setAsking('form');
      else leave(false);
    },
    closeSheet() {
      if (running.current) return setWanted('sheet');
      if (dirty) setAsking('sheet');
      else {
        leave(false);
        drawer.close();
      }
    },
    discard() {
      if (running.current) {
        // Leave: the write goes on without this form.
        session.current += 1;
        running.current = null;
        setInFlight(false);
        setSlow(false);
        setSaving(false);
        setWanted(null);
        if (wanted) return out(wanted);
        leave(true);
        answer?.(true);
        return;
      }
      const sheet = asking === 'sheet';
      leave(false);
      if (sheet) drawer.close();
      else answer?.(true);
    },
    keep() {
      setAsking(null);
      setWanted(null);
      if (!answer) return;
      answer(false);
      drawer.stayed();
    },
    async keepMine() {
      if (running.current) return;
      const mine = session.current;
      const name = write.row?.title ?? id;
      await track(
        (async () => {
          kept.current = true;
          await write.keepMine();
          if (session.current !== mine) {
            lateRefusal(name);
            return false;
          }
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
