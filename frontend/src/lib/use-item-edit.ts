import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { isDirty, keepMineEtag, reduce, type HostAction, type HostState, type Version } from '@/components/item-editor/editor-host';
import type { ItemPatch } from '@/lib/live-store';
import { NoAnswerError, PartialWriteError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { type ItemCopy, readCopy, useFormCopy } from '@/lib/form-copy';
import { addNotice } from '@/lib/notices';
import { formOf, useHeldNavigation } from '@/lib/use-held-navigation';
import { toLf, withEndings } from '@/lib/line-endings';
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
  /** The form holds what it held when the page ended. */
  restored: boolean;
  /** A save runs. */
  saving: boolean;
  /** A way out waits for the write that runs. */
  leaving: boolean;
  /** The write runs unusually long: the ways out ask instead of waiting. */
  slow: boolean;
  /** The last save got no answer: it may have been written (`error` says so). */
  unanswered: boolean;
  /** `error` tells of a step that failed after the change was written. */
  inPart: boolean;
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
  asking: 'form' | 'sheet' | 'navigation' | 'reload' | 'unanswered' | null;
  /** One change of a field: it goes into the draft of the item, nothing is sent. */
  change: (patch: ItemPatch) => void;
  /** Pick a new parent that Save creates. */
  createParent: (title: string, type: string) => void;
  /**
   * Writes every change as one patch with one `ifMatch`; the form closes unless the server refused it (the changes stay), it conflicts,
   * something was typed while it ran, or `stay` keeps the form open.
   */
  save: (stay?: boolean) => Promise<void>;
  /** The description as the form holds it; `null` until the text of the item has loaded. */
  text: HostState | null;
  /** The text on disk is newer than the one the draft is based on, and not loaded yet. */
  stale: boolean;
  /** The loaded text of the item and the version its row has now. */
  loadText: (item: Version, rowEtag: string) => void;
  typeText: (text: string) => void;
  /** The editor shows this text. */
  shownText: (value: string) => void;
  /** The item left the list while the form is open. */
  gone: () => void;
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

/** A create of the new parent without an answer may have written it: sending it again could create it twice. */
const parentMayExist = (title: string) => `No answer from the server. “${title}” may exist already: pick it from the list, or create it again.`;
/** A way out waits this long for the answer of a write before it asks. */
const ANSWER_MS = 10_000;
/** The reducer of the description, which also forgets it when the form closes. */
const textOfForm = (state: HostState | null, action: HostAction | { type: 'closed' }) => (action.type === 'closed' ? null : reduce(state, action));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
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
  // Says of `error` that the change is written all the same.
  const [inPart, setInPart] = useState(false);
  const [inFlight, setInFlight] = useState(false);
  const [slow, setSlow] = useState(false);
  // Where the person wants to go once the write that runs has landed.
  const [wanted, setWanted] = useState<'form' | 'sheet' | null>(null);
  const [asking, setAsking] = useState<'form' | 'sheet' | 'reload' | null>(null);
  const [text, dispatch] = useReducer(textOfForm, null);
  // The editor works with LF only: each version's own text, by its LF form, gives the untouched lines their endings back.
  const raws = useRef(new Map<string, string>());
  const [saved, setSaved] = useState(false);
  const [restored, setRestored] = useState(false);
  // A new parent whose create got no answer, until another parent is chosen.
  const [mayExist, setMayExist] = useState<string | null>(null);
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
    setRestored(false);
    setMayExist(null);
    setAdded([]);
    removed.current = new Map();
    dispatch({ type: 'closed' });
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
  // The answer to a write the person left may come after the page is gone.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  const shows = () => mounted.current && open.current && item.current === id;
  // Counts the writes the person left without an answer: such a write answers to no form.
  const session = useRef(0);
  // The person's changes, counted: a save that returns knows whether something came after it.
  const changes = useRef(0);
  const kept = useRef(false);
  const unsaved = useSyncExternalStore(itemWriter.subscribe, () => itemWriter.unsaved(id));
  // `unsaved` also holds for an item that left the list: the typed text is still in the draft, so leaving still asks.
  const textDirty = text !== null && isDirty(text);
  const dirty = editing && (newParent !== null || unsaved || textDirty);
  const stale = editing && text !== null && write.row !== undefined && text.base.etag !== itemWriter.version(id);
  // A navigation inside the app that changes the open items (Back, another item, a close from the list) waits for the same question;
  // closing the tab asks the browser's own. `holding` reads the last render: a Discard or Save lets the next navigation through.
  const holding = useRef(false);
  holding.current = dirty;
  const answer = useHeldNavigation({
    holding,
    leaves: (from, to) => formOf(from) !== formOf(to),
    running,
    stayed: () => host.current.stayed()
  });

  const name = useRef(id);
  if (write.row) name.current = write.row.title;
  // A parent that may exist is kept too: a reload aborts the create before the page says so.
  const copy = useFormCopy<ItemCopy>(id, editing, dirty || (editing && mayExist !== null), () => {
    const draft = itemWriter.draft(id);
    const { body: _, ...patch } = draft?.patch ?? {};
    return { title: name.current, baseEtag: draft?.baseEtag ?? '', patch, text: textDirty ? { base: text.base, draft: text.draft, conflict: text.conflict } : null, newParent, mayExist: saving && newParent ? newParent.title : mayExist, added };
  });

  useEffect(() => {
    if (!editing) return;
    kept.current = false;
    // The page ended with this form open: what it held comes back. Without the row there is nothing to put it on.
    const stored = itemWriter.version(id) === undefined ? undefined : readCopy<ItemCopy>(id);
    if (stored) {
      if (Object.keys(stored.patch).length > 0) itemWriter.restore(id, stored.patch, stored.baseEtag);
      if (stored.mayExist !== null) {
        setMayExist(stored.mayExist);
        setError(parentMayExist(stored.mayExist));
        setAttention((n) => n + 1);
      } else setNewParent(stored.newParent);
      setAdded(stored.added);
      if (stored.text) dispatch({ type: 'restored', ...stored.text });
      setRestored(true);
    }
    return () => {
      if (!kept.current) itemWriter.dismiss(id);
      dispatch({ type: 'closed' });
    };
  }, [editing, id]);

  const leave = (keepChange: boolean) => {
    copy.drop();
    kept.current = keepChange;
    holding.current = false;
    if (!keepChange) write.reload();
    setNewParent(null);
    setError(null);
    setUnanswered(false);
    setAsking(null);
    setSaved(false);
    setRestored(false);
    setMayExist(null);
    setAdded([]);
    removed.current.clear();
    dispatch({ type: 'closed' });
    onEditingChange(false);
  };
  const touch = () => {
    changes.current += 1;
    setSaved(false);
  };
  const extra: ItemEdit['extra'] = {
    add(key) {
      touch();
      setAdded((keys) => (keys.includes(key) ? keys : [...keys, key]));
    },
    set(key, value, stored) {
      touch();
      // Back to what is stored (or to what the write in flight stores), or a new key emptied: nothing more to write.
      const base = itemWriter.sendingExtra(id, key) ?? stored;
      if (value === base || (base === undefined && value === '')) write.forgetExtra(key);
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
      else write.forgetExtra(key);
    }
  };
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
  const lateRefusal = (title: string, view = itemWriter.view(id)) => {
    const why = view.state === 'conflict' ? 'This item changed on disk; your change was not saved.' : view.state === 'failed' ? view.message : null;
    if (why === null) return;
    if (!shows()) itemWriter.dismiss(id);
    addNotice(`“${title}”: ${why}`);
  };
  /**
   * The one write of the form, "Keep mine" included (`mine`: it goes on top of the version on disk); it answers whether nothing is
   * left to write. The description goes with it only when it differs from the text it is based on.
   */
  const send = async (stay: boolean, mine = false): Promise<boolean> => {
    const started = session.current;
    const name = write.row?.title ?? id;
    setSaving(true);
    setSaved(false);
    setError(null);
    setUnanswered(false);
    const sent = changes.current;
    let created: string | undefined;
    // From here until the end, the parent's creation included, a "Leave" holds the item.
    const release = itemWriter.job(id);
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
          setMayExist(newParent.title);
          throw new Error(parentMayExist(newParent.title));
        });
        created = `The new parent “${newParent.title}” (${made.id}) was created`;
        setNewParent(null);
        write.edit({ parent: made.id });
      }
      const body = text !== null && isDirty(text) ? text.draft : null;
      if (body === null) write.drop(['body']);
      else {
        const raw = withEndings(raws.current.get(text!.base.body) ?? text!.base.body, body);
        raws.current.set(body, raw);
        write.edit({ body: raw });
      }
      // The version the file has after this write, for the description: it knows its own text when the server sends it back.
      const version = text !== null && itemWriter.unsaved(id) ? { body: body ?? text.base.body, etag: keepMineEtag(text) } : null;
      if (version) dispatch({ type: 'saving', sent: version });
      // Keep mine of a text that is back to the one it was based on: nothing to overwrite, the disk version stands.
      else if (mine && text !== null) dispatch({ type: 'reload' });
      const keys = write.pending.setExtra?.map((entry) => entry.key) ?? [];
      kept.current = true;
      let etag: string | undefined;
      let view = itemWriter.view(id);
      try {
        const over = mine && view.state === 'conflict';
        etag = await (over ? write.keepMine : write.save)({ keepOnRefusal: true });
        view = itemWriter.view(id);
      } catch (failure) {
        const landed = failure instanceof PartialWriteError ? failure.etag : undefined;
        if (landed) setAdded((all) => all.filter((key) => !keys.includes(key)));
        if (version) dispatch(landed ? { type: 'saved', item: { body: version.body, etag: landed }, sent: version } : { type: 'failed' });
        throw failure;
      } finally {
        // The description stays in the form, not in the draft of the fields.
        const conflicted = itemWriter.view(id);
        write.drop(['body']);
        view = conflicted;
      }
      if (version) dispatch(view.state === 'conflict' ? { type: 'conflict' } : etag ? { type: 'saved', item: { body: version.body, etag }, sent: version } : { type: 'failed' });
      if (session.current !== started) {
        lateRefusal(name, view);
        return false;
      }
      // Another item took the session meanwhile (Discard, then the navigation): this answer is not its.
      if (item.current !== id) return false;
      if (view.state === 'conflict' || view.state === 'failed') {
        kept.current = false;
        setAttention((n) => n + 1);
        return false;
      }
      setAdded((all) => all.filter((key) => !keys.includes(key))); // stored keys now
      setRestored(false);
      if (stay || changes.current !== sent) {
        kept.current = false;
        setSaved(changes.current === sent);
      } else leave(true);
      return changes.current === sent;
    } catch (failure) {
      if (session.current !== started) {
        if (!shows()) itemWriter.dismiss(id);
        addNotice(`“${name}”: ${messageOf(failure)}`);
        return false;
      }
      if (item.current !== id) return false;
      kept.current = false;
      // Without an answer to the save it may have landed: then nothing says that the change was not saved.
      const unknown = failure instanceof NoAnswerError;
      const partial = failure instanceof PartialWriteError;
      setError((created ? `${created}${unknown || partial ? '. ' : ', but the change was not saved: '}` : '') + messageOf(failure));
      setUnanswered(unknown);
      setInPart(partial);
      setAttention((n) => n + 1);
      return false;
    } finally {
      release();
      if (session.current === started) setSaving(false);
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
    unanswered,
    inPart,
    text,
    stale,
    loadText(loaded, rowEtag) {
      raws.current.set(toLf(loaded.body), loaded.body);
      dispatch({ type: 'server', item: { body: loaded.body, etag: loaded.etag }, rowEtag, mine: itemWriter.made(id, loaded.etag) });
    },
    typeText(value) {
      touch();
      dispatch({ type: 'typed', text: value });
    },
    shownText: (value) => dispatch({ type: 'shown', value }),
    gone: () => dispatch({ type: 'deleted' }),
    saved,
    restored,
    attention,
    error,
    asking: inFlight ? (slow && (wanted !== null || answer !== null) ? 'unanswered' : null) : (asking ?? (answer ? 'navigation' : null)),
    change(patch) {
      touch();
      if (patch.parent !== undefined) {
        setNewParent(null);
        setMayExist(null);
      }
      // Taking out a link the server's refusal names takes its message along.
      const unlinked = [...(patch.removeBlockedBy ?? []), ...(patch.removeBlocking ?? [])];
      if (unlinked.some((other) => error?.includes(other))) setError(null);
      write.edit(patch);
    },
    createParent(title, type) {
      touch();
      setMayExist(null);
      setNewParent({ title, type });
    },
    showMessage: () => setAttention((n) => n + 1),
    async save(stay = false) {
      // A question stands, a write runs, the text is in conflict, or there is nothing to write and the form stays: nothing to do.
      if (saving || running.current || asking || answer || text?.conflict || (stay && !dirty)) return;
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
        itemWriter.abandon(id);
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
      else if (asking !== 'reload') answer?.(true);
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
      if (editing) return track(send(false, true));
      // From the read view: the fields only.
      await write.keepMine();
    },
    reload() {
      // The banner's Reload drops every change and closes the form; a typed description is asked about first.
      if (editing && textDirty) return setAsking('reload');
      write.reload();
      if (editing) leave(false);
    },
    dismiss() {
      write.dismiss();
      if (editing && write.view.state === 'gone') leave(false);
    }
  };
}
