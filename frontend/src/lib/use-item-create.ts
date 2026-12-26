import { useEffect, useRef, useState } from 'react';
import { extraRows, type ExtraRow } from '@/components/item-edit/extra-keys-model';
import type { CreateItemInput, ItemRowFragment } from '@/graphql/writes/generated';
import { newId, type NewCopy, readCopy, useFormCopy } from '@/lib/form-copy';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import type { ItemPatch } from '@/lib/live-store';
import { NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import type { NewItemStart } from '@/lib/new-item';
import { addNotice } from '@/lib/notices';
import { mergePatch, without, withoutExtraKey } from '@/lib/patch-merge';
import { refusedField } from '@/lib/refusal';
import { formOf, useHeldNavigation } from '@/lib/use-held-navigation';
import { useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

export const NO_ANSWER = 'No answer from the server. The item may have been created: check the list before you create it again.';

/** `patch` without what says the same as the form says by itself, so that a value set back counts as nothing typed. */
function typedOnly(patch: ItemPatch, standard: Partial<ItemPatch>): ItemPatch {
  return Object.fromEntries(Object.entries(patch).filter(([key, value]) => value !== standard[key as keyof ItemPatch] && !(value === '' && (key === 'title' || key === 'body'))));
}

/** What a start carries counts as typed. */
const typedBy = ({ title, type }: NewItemStart): ItemPatch => ({ ...(title && { title }), ...(type && { type }) });

/** What the last create sent: its title, the form then, and what tells the items that were there before. */
type Sent = { title: string; form: string; before: { has: (id: string) => boolean } };
const sentBy = (copy: NewCopy | undefined): Sent => ({ title: copy?.sent?.title ?? '', form: '', before: new Set(copy?.sent?.before) });

type Options = {
  /** The parent the URL preselects. */
  preset: string | undefined;
  start: NewItemStart;
  /** The item exists; unless `left` says that the form went meanwhile, the host opens it, or with `another` the next form. */
  onCreated: (item: ItemRowFragment, left: () => boolean, another: boolean) => Promise<void>;
  /** The form goes, with what was typed. */
  onClose: () => void;
  fetchIds?: FetchIds;
};

/**
 * The session of the form of a new item: what the person typed (a patch over the defaults of the project), and the one `createItem`
 * that sends all of it. With "Create another" the next form starts with what the item before had. A create without an answer may have written the item, so nothing is ever sent again by itself. While something
 * is typed or a create runs, leaving asks first.
 */
export function useItemCreate({ preset, start, onCreated, onClose, fetchIds = fetchItemIds }: Options) {
  const workflow = useWorkflow();
  const { rows } = useSnapshot();
  // What a form of this parent held when the page ended.
  const slot = newId(preset);
  const [stored] = useState(() => readCopy<NewCopy>(slot));
  const [restored, setRestored] = useState(stored !== undefined);
  const [patch, setPatch] = useState<ItemPatch>(() => stored?.patch ?? typedBy(start));
  const [another, setAnother] = useState(() => start.previous !== undefined);
  // A create of this start failed: the line about the item before goes, so that it is not read as this one, until the next start.
  const [failed, setFailed] = useState(false);
  const [prefix, setPrefix] = useState(stored?.prefix ?? '');
  const [added, setAdded] = useState<readonly string[]>(stored?.added ?? []);
  const [sending, setSending] = useState(false);
  // A create that ran when the page ended had no answer here.
  const [error, setError] = useState<string | null>(stored?.sent ? NO_ANSWER : null);
  const [unanswered, setUnanswered] = useState(stored?.sent !== undefined);
  const [attention, setAttention] = useState(0);
  const [asked, setAsked] = useState<'form' | 'unanswered' | null>(null);
  const [parentProblem, setParentProblem] = useState<string | null>(null);
  // Each new start in the open form is a round of its own: a create of an earlier one is only told.
  const round = useRef(0);
  // The new start that waits for the answer to the leave question.
  const pending = useRef<(() => void) | null>(null);

  // What the last create sent, and the rows as they were then: after a lost answer the form looks for the item among the new ones.
  const sent = useRef<Sent>(sentBy(stored));
  const made = unanswered ? Array.from(rows.values()).find((row) => row.title === sent.current.title && !sent.current.before.has(row.id))?.id : undefined;

  // A parent that cannot hold the default type gives the form the first type it can hold.
  const holds = preset ? workflow.type(rows.get(preset)?.type ?? '').childTypes : null;
  const { defaults } = workflow;
  const type = holds?.length && !holds.includes(defaults.type) ? holds[0]! : defaults.type;
  // What the form holds before anything is typed: the defaults of the project, or what the item before had.
  const { previous } = start;
  const standard = { type: previous?.type ?? type, status: defaults.status, priority: previous?.priority ?? defaults.priority, parent: preset ?? '' };
  const values = {
    title: patch.title ?? '',
    type: patch.type ?? standard.type,
    status: patch.status ?? standard.status,
    priority: patch.priority ?? standard.priority,
    tags: [...without(previous?.tags, patch.removeTags), ...(patch.addTags ?? [])]
  };
  const parentId = patch.parent ?? standard.parent;
  const parent = parentId ? { id: parentId, title: rows.get(parentId)?.title ?? parentId } : null;

  // The server says whether the parent may hold the chosen type; the value stays either way.
  useEffect(() => {
    setParentProblem(null);
    if (!parentId || !values.type) return;
    let current = true;
    fetchIds({ eligibleParentForType: values.type }).then(
      (ids) => {
        const title = rows.get(parentId)?.title ?? parentId;
        if (current && !ids.includes(parentId)) setParentProblem(`${title} cannot hold ${/^[aeiou]/i.test(values.type) ? 'an' : 'a'} ${values.type}`);
      },
      () => {} // the server judges the create anyway
    );
    return () => void (current = false);
  }, [parentId, values.type]); // eslint-disable-line react-hooks/exhaustive-deps -- once per parent and type

  const dirty = Object.keys(patch).length > 0 || prefix.trim() !== '' || added.length > 0;
  const running = useRef<Promise<boolean> | null>(null);
  const copy = useFormCopy<NewCopy>(slot, true, dirty || sending, () => {
    const { title, before } = sent.current;
    const same = sending || unanswered ? { title, before: Array.from(rows.values()).filter((row) => row.title === title && before.has(row.id)).map((row) => row.id) } : undefined;
    return { patch, prefix, added, parent: preset, start, sent: same };
  });
  // The form is over (created, discarded or left): nothing holds a step any more, and a late answer goes to the message region.
  const over = useRef(false);
  const holding = useRef(false);
  holding.current = !over.current && (dirty || sending);
  const answer = useHeldNavigation({ holding, leaves: (from, to) => formOf(from) !== formOf(to), running, stayed: () => {} });
  const held = useRef(answer);
  held.current = answer;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const refused = error && !unanswered ? refusedField(error) : undefined;
  const change = (next: ItemPatch) => {
    // The refusal goes with what answers it: another parent or type for a refused parent, or a link it names taken out again.
    const parentAnswered = refused === 'parent' && (next.parent !== undefined || next.type !== undefined);
    const linkTaken = !unanswered && [...(next.removeBlockedBy ?? []), ...(next.removeBlocking ?? [])].some((id) => error?.includes(id));
    if (parentAnswered || linkTaken) setError(null);
    setPatch((last) => typedOnly(mergePatch(last, next), standard));
  };
  const extra = {
    rows: extraRows({}, patch, added) as readonly ExtraRow[],
    add: (key: string) => setAdded((keys) => (keys.includes(key) ? keys : [...keys, key])),
    set: (key: string, value: string) => setPatch((last) => (value === '' ? withoutExtraKey(last, key) : mergePatch(last, { setExtra: [{ key, value }] }))),
    remove: (key: string) => {
      setAdded((keys) => keys.filter((other) => other !== key));
      setPatch((last) => withoutExtraKey(last, key));
    }
  };

  const send = async (): Promise<boolean> => {
    const title = values.title.trim();
    const input: CreateItemInput = {
      title,
      type: values.type,
      status: values.status,
      priority: values.priority || undefined,
      tags: values.tags.length > 0 ? [...values.tags] : undefined,
      body: patch.body,
      parent: parentId || undefined,
      blockedBy: patch.addBlockedBy,
      blocking: patch.addBlocking,
      prefix: prefix.trim() || undefined,
      setExtra: patch.setExtra
    };
    sent.current = { title, form: JSON.stringify([patch, prefix, added]), before: rows };
    setSending(true);
    setError(null);
    setUnanswered(false);
    const mine = round.current;
    const gone = () => !mounted.current || mine !== round.current;
    try {
      const item = await mutator.createItem(input);
      if (mine === round.current) copy.drop();
      // A step held meanwhile is the newer wish: the new start that waits goes.
      const next = held.current ? null : pending.current;
      // The person left the form, or waits to go elsewhere or to start anew: the item is told, not opened.
      if (gone() || over.current || held.current !== null || next) {
        addNotice(`Created “${title}”`);
        if (gone()) return true;
        over.current = true;
        holding.current = false;
        setAsked(null);
        next?.();
        return true;
      }
      over.current = true;
      holding.current = false;
      // The answer is there: no question asks to leave "without" it any more.
      setAsked(null);
      await onCreated(item, gone, another);
      return true;
    } catch (failure) {
      const unknown = failure instanceof NoAnswerError;
      const message = unknown ? NO_ANSWER : failure instanceof Error ? failure.message : String(failure);
      if (gone() || over.current) {
        addNotice(unknown ? `“${title}”: ${message}` : `“${title}” was not created: ${message}`);
        return false;
      }
      pending.current = null;
      setAsked(null);
      setUnanswered(unknown);
      setError(message);
      setFailed(true);
      setAttention((n) => n + 1);
      return false;
    } finally {
      // A new start has its own state by now.
      if (mine === round.current) {
        running.current = null;
        setSending(false);
      }
    }
  };
  /** A press of "Create" (or "Create again"): one create at a time. */
  const create = () => {
    if (running.current || over.current || !workflow.ready || values.title.trim() === '') return;
    setAsked(null);
    running.current = send();
  };

  const leave = () => {
    copy.drop();
    over.current = true;
    holding.current = false;
    setAsked(null);
  };

  /** The form starts anew with the values of `start`; what was typed goes. */
  const restart = (start: NewItemStart, parent: string | undefined) => {
    copy.drop();
    // What waits for this parent comes back instead of being written over.
    const next = readCopy<NewCopy>(newId(parent));
    setRestored(next !== undefined);
    sent.current = sentBy(next);
    round.current++;
    pending.current = null;
    running.current = null;
    over.current = false;
    holding.current = false;
    setPatch(next?.patch ?? typedBy(start));
    // A start from outside opens the form with the box off.
    if (!start.previous) setAnother(false);
    setPrefix(next?.prefix ?? '');
    setAdded(next?.added ?? []);
    setSending(false);
    setError(next?.sent ? NO_ANSWER : null);
    setFailed(false);
    setUnanswered(next?.sent !== undefined);
    setAsked(null);
  };

  return {
    another,
    setAnother,
    /** The item the form names as created just before, if it still should. */
    created: failed ? undefined : previous,
    refused,
    values,
    parent,
    parentProblem,
    patch,
    change,
    extra,
    prefix,
    setPrefix: (next: string) => {
      if (refused === 'prefix') setError(null);
      setPrefix(next);
    },
    dirty,
    /** The form holds what it held when the page ended. */
    restored,
    /** After a lost answer: the item of that title that has reached the list since. */
    made,
    /** The form is over: nothing holds the step the host takes next. */
    leave,
    /** "Open it" after a lost answer: `go` at once, but what was changed since the send would be lost, so that asks first. */
    open: (go: () => void) => {
      const goOn = () => {
        pending.current = null;
        leave();
        go();
      };
      if (JSON.stringify([patch, prefix, added]) === sent.current.form) return goOn();
      pending.current = goOn;
      setAsked('form');
    },
    /** Changes with each new start: the form mounts its fields anew. */
    round: round.current,
    /**
     * A new start for the open form: at once while nothing is typed, else after "Discard changes?" (or "Leave without the answer?").
     * `apply` puts the rest of it, the parent and the name, where the host holds them.
     */
    replace: (start: NewItemStart, parent: string | undefined, apply: () => void) => {
      const go = () => {
        restart(start, parent);
        apply();
      };
      if (over.current || !(dirty || running.current)) return go();
      pending.current = go;
      setAsked(running.current ? 'unanswered' : 'form');
    },
    sending,
    error,
    unanswered,
    attention,
    create,
    /** Enter in the title, or Mod+S: after a missing answer it only shows the message, a second try needs the button. */
    submit: () => (unanswered ? setAttention((n) => n + 1) : create()),
    showMessage: () => setAttention((n) => n + 1),
    /** Cancel, Escape or Close: at once while nothing was typed. */
    cancel: () => {
      // Created, on its way to the list: nothing to ask.
      if (over.current) return onClose();
      pending.current = null;
      if (running.current) return setAsked('unanswered');
      if (dirty) return setAsked('form');
      leave();
      onClose();
    },
    /** The question before leaving, or `null`. */
    asking: sending ? (asked ?? (answer ? ('unanswered' as const) : null)) : (asked ?? (answer ? ('form' as const) : null)),
    /** Discard (or Leave): a held step is the newer wish and goes on; else the new start that waits, else the form closes. */
    discard: () => {
      if (pending.current && !answer) return pending.current();
      pending.current = null;
      leave();
      if (answer) answer(true);
      else onClose();
    },
    keep: () => {
      pending.current = null;
      setAsked(null);
      answer?.(false);
    }
  };
}

export type ItemCreateSession = ReturnType<typeof useItemCreate>;
