import { useEffect, useRef, useState } from 'react';
import { extraRows, type ExtraRow } from '@/components/item-edit/extra-keys-model';
import type { CreateItemInput, ItemRowFragment } from '@/graphql/writes/generated';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import type { ItemPatch } from '@/lib/live-store';
import { NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import type { NewItemStart } from '@/lib/new-item';
import { addNotice } from '@/lib/notices';
import { mergePatch, withoutExtraKey } from '@/lib/patch-merge';
import { useHeldNavigation } from '@/lib/use-held-navigation';
import { useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';

export const NO_ANSWER = 'No answer from the server. The item may have been created: check the list before you create it again.';

/** The part of a location the form stands for: going anywhere else leaves it. */
const formOf = (search: string) => {
  const params = new URLSearchParams(search);
  return [params.get('new'), ...params.getAll('item')].join('\n');
};

/** `patch` without what says the same as the form says by itself, so that a value set back counts as nothing typed. */
function typedOnly(patch: ItemPatch, standard: Partial<ItemPatch>): ItemPatch {
  return Object.fromEntries(Object.entries(patch).filter(([key, value]) => value !== standard[key as keyof ItemPatch] && !(value === '' && (key === 'title' || key === 'body'))));
}

type Options = {
  /** The parent the URL preselects. */
  preset: string | undefined;
  start: NewItemStart;
  /** The item exists; the host opens it. */
  onCreated: (item: ItemRowFragment) => Promise<void>;
  /** The form goes, with what was typed. */
  onClose: () => void;
  fetchIds?: FetchIds;
};

/**
 * The session of the form of a new item: what the person typed (a patch over the defaults of the project), and the one `createItem`
 * that sends all of it. A create without an answer may have written the item, so nothing is ever sent again by itself. While something
 * is typed or a create runs, leaving asks first.
 */
export function useItemCreate({ preset, start, onCreated, onClose, fetchIds = fetchItemIds }: Options) {
  const workflow = useWorkflow();
  const { rows } = useSnapshot();
  const [patch, setPatch] = useState<ItemPatch>(() => ({ ...(start.title && { title: start.title }), ...(start.type && { type: start.type }) }));
  const [prefix, setPrefix] = useState('');
  const [added, setAdded] = useState<readonly string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const [attention, setAttention] = useState(0);
  const [asked, setAsked] = useState<'form' | 'unanswered' | null>(null);
  const [parentProblem, setParentProblem] = useState<string | null>(null);

  // A parent that cannot hold the default type gives the form the first type it can hold.
  const holds = preset ? workflow.type(rows.get(preset)?.type ?? '').childTypes : null;
  const { defaults } = workflow;
  const type = holds?.length && !holds.includes(defaults.type) ? holds[0]! : defaults.type;
  const standard = { type, status: defaults.status, priority: defaults.priority, parent: preset ?? '' };
  const values = {
    title: patch.title ?? '',
    type: patch.type ?? standard.type,
    status: patch.status ?? standard.status,
    priority: patch.priority ?? standard.priority,
    tags: patch.addTags ?? []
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

  const change = (next: ItemPatch) => {
    // Taking out a link the server's refusal names takes its message along, as in the edit form.
    if ([...(next.removeBlockedBy ?? []), ...(next.removeBlocking ?? [])].some((id) => error?.includes(id))) setError(null);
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
    setSending(true);
    setError(null);
    setUnanswered(false);
    try {
      const made = await mutator.createItem(input);
      // The person left the form, or waits to go elsewhere: the item is told, not opened.
      const away = over.current || held.current !== null || !mounted.current;
      over.current = true;
      holding.current = false;
      if (away) addNotice(`Created “${title}”`);
      else await onCreated(made);
      return true;
    } catch (failure) {
      const unknown = failure instanceof NoAnswerError;
      const message = unknown ? NO_ANSWER : failure instanceof Error ? failure.message : String(failure);
      if (over.current || !mounted.current) {
        addNotice(unknown ? `“${title}”: ${message}` : `“${title}” was not created: ${message}`);
        return false;
      }
      setAsked(null);
      setUnanswered(unknown);
      setError(message);
      setAttention((n) => n + 1);
      return false;
    } finally {
      running.current = null;
      setSending(false);
    }
  };
  /** A press of "Create" (or "Create again"): one create at a time. */
  const create = () => {
    if (running.current || over.current || !workflow.ready || values.title.trim() === '') return;
    setAsked(null);
    running.current = send();
  };

  const leave = () => {
    over.current = true;
    holding.current = false;
    setAsked(null);
  };

  return {
    values,
    parent,
    parentProblem,
    patch,
    change,
    extra,
    prefix,
    setPrefix,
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
      if (running.current) return setAsked('unanswered');
      if (dirty) return setAsked('form');
      leave();
      onClose();
    },
    /** The question before leaving, or `null`. */
    asking: sending ? (asked ?? (answer ? ('unanswered' as const) : null)) : (asked ?? (answer ? ('form' as const) : null)),
    /** Discard (or Leave): the held step goes on, else the form closes. */
    discard: () => {
      leave();
      if (answer) answer(true);
      else onClose();
    },
    keep: () => {
      setAsked(null);
      answer?.(false);
    }
  };
}

export type ItemCreateSession = ReturnType<typeof useItemCreate>;
