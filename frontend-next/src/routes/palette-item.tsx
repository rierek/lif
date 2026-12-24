import { useNavigate } from '@tanstack/react-router';
import { Check, CircleCheckBig, CircleX, Copy, Focus, Pencil, Tag, Tags, Trash2, Workflow, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CommandPaletteRow, CommandPaletteStep } from '@/components/command-palette/command-palette';
import { tagOptions } from '@/components/find/facet-state';
import { leftOut, typesOf } from '@/components/item-picker/model';
import { StatusLabel } from '@/components/item/status-label';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import type { ItemFilter } from '@/graphql/writes/generated';
import { WRITES_OFF } from '@/lib/connection';
import { requestEdit } from '@/lib/edit-request';
import { FORM_FIRST, itemOffs } from '@/lib/item-off';
import { allowed, interaction, noParentReason, type ActionTarget, type InteractionId, type ItemFacts } from '@/lib/interactions';
import type { ItemPatch, Row } from '@/lib/live-store';
import { matches } from '@/lib/palette';
import { undoWrite, writeItem } from '@/lib/palette-write';
import { scopableIds } from '@/lib/scope';
import { itemWriter } from '@/lib/use-item-write';
import { searchKey, useItemSearch } from '@/lib/use-item-search';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import type { ItemAsk } from './item-action-flow';

/** An action row and the names it is found by. */
export type Entry = CommandPaletteRow & { other?: string };

export type ItemStep = 'status' | 'type' | 'priority' | 'parent' | 'tags';

/** A message after the palette did something, with the way back where there is one. */
export type Said = { message: string; undo?: () => void };

const SHOWN_PARENTS = 50;
const NO_ITEM = 'Open an item or put the focus on a row to act on it.';
const NO_ITEM_TYPED = 'Open an item or put the focus on a row first.';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

type PaletteItemProps = {
  /** What the palette acts on; fixed while it is open. */
  target: ActionTarget;
  open: boolean;
  text: string;
  setText: (text: string) => void;
  step: ItemStep | null;
  setStep: (step: ItemStep | null) => void;
  /** The focus goes to the list or tree of the page that opens. */
  focusMain: () => void;
  /** Close the palette; the focus goes back to where it was. */
  close: () => void;
  /** Close the palette because `to` takes the person elsewhere; `focus` runs once it is there. */
  leave: (to: () => Promise<void> | void, focus?: () => void) => void;
  /** Ask for Complete, Scrap or Delete: the existing dialog opens. */
  ask: (kind: ItemAsk['kind'], id: string) => void;
  say: (said: Said) => void;
  onItems: boolean;
  search: Record<string, unknown> & { item?: readonly string[] };
  phone: boolean;
};

export interface PaletteItem {
  /** The rows of the group Item without text. */
  rows: Entry[];
  /** The rows a typed text may find: the actions, and the values of status, type and priority from two letters on. */
  findable: (query: string) => Entry[];
  /** What the rows act on, under the field. */
  context?: ReactNode;
  notice?: ReactNode;
  /** The step, its rows and what stands around them. */
  view?: { step: CommandPaletteStep; heading: string; rows: Entry[]; empty?: string; foot?: string };
  /** Forget what the last opening or step said. */
  reset: () => void;
}

/** The group Item of the palette: what can be done with the one item in front of the person. */
export function usePaletteItem({ target, open, text, setText, step, setStep, focusMain, close, leave, ask, say, onItems, search, phone }: PaletteItemProps): PaletteItem {
  const navigate = useNavigate();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const { rows: all } = useSnapshot();
  const id = target.kind === 'item' ? target.id : '';
  const item: Row | undefined = all.get(id);
  /** The row whose write is on its way; a second press does nothing. */
  const [saving, setSaving] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ message: string; again?: () => void } | null>(null);
  const [note, setNote] = useState<string>();
  // A write that lands after its opening closed (or another one began) leaves the palette alone.
  const isOpen = useRef(open);
  const opening = useRef(0);
  useEffect(() => {
    isOpen.current = open;
    if (open) opening.current++;
  }, [open]);

  const filter: ItemFilter | undefined = step === 'parent' && item ? { eligibleParentFor: [id] } : undefined;
  const eligible = useItemSearch(filter);
  const named = useItemSearch(filter && text.trim() ? { ...filter, search: text.trim() } : undefined);

  const commit = async (row: string, patch: ItemPatch, done: (written: Exclude<Awaited<ReturnType<typeof writeItem>>, { message: string }>, left: boolean) => void) => {
    const now = itemRow();
    if (!now) return;
    setSaving(row);
    setRefusal(null);
    setNote(undefined);
    const mine = opening.current;
    const written = await writeItem(itemWriter, now, patch);
    const left = !isOpen.current || opening.current !== mine;
    if (opening.current === mine) setSaving(null);
    if ('version' in written) return done(written, left);
    // The person left while the write ran: the refusal is said as a message.
    if (left) return say({ message: `“${now.title}”: ${written.message}` });
    setRefusal({ message: written.message, again: written.again ? () => void commit(row, patch, done) : undefined });
  };
  // The newest row: a write started from a banner button runs after renders.
  const latest = useRef(all);
  latest.current = all;
  const itemRow = () => latest.current.get(id);

  /** Close, and offer the way back. */
  const change = (row: string, patch: ItemPatch, message: string) =>
    void commit(row, patch, (written, left) => {
      if (!left) close();
      say({
        message,
        undo: () => void undoWrite(itemWriter, written, itemWriter.version(id) === undefined ? undefined : latest.current.get(id)).then((result) => say({ message: result }))
      });
    });

  const blocked = connection !== 'live' ? WRITES_OFF[connection] : itemOffs.get(id) ?? (id && itemWriter.unsaved(id) ? FORM_FIRST : undefined);
  const archived = item ? workflow.status(item.status).archive : false;
  const facts: ItemFacts = { status: item?.status ?? '', archived, container: scopableIds(all.values()).has(id) };

  /** A row that writes: off while nothing can be written (the reason stands once above), and while a write runs. */
  const writes = (entry: Entry): Entry => {
    if (blocked) return { ...entry, off: true };
    if (saving === entry.id) return { ...entry, off: true, detail: 'Saving…' };
    return saving ? { ...entry, off: true } : entry;
  };
  const row = (action: InteractionId, glyph: LucideIcon, onRun: () => void, more?: Partial<Entry>): Entry => {
    const entry = interaction(action);
    return { id: action, name: entry.label, other: entry.other, icon: <Icon glyph={glyph} />, onRun, ...more };
  };
  const refused = (action: InteractionId, detail?: string): Partial<Entry> => {
    const rule = allowed(action, facts);
    return rule === true ? { detail } : { off: rule };
  };
  const toStep = (next: ItemStep) => () => {
    setRefusal(null);
    setNote(undefined);
    setStep(next);
  };

  const noParent = item && noParentReason(item.type, workflow.types);
  const parent = item?.parentId ? all.get(item.parentId) : undefined;

  const setValue = (field: 'status' | 'type' | 'priority', value: string, rowId: string) => {
    if (!item) return;
    if (item[field] === value) return close();
    change(rowId, { [field]: value }, `Set ${field} of “${item.title}” to ${value}.`);
  };
  const valuesOf = (field: 'status' | 'type' | 'priority') =>
    (field === 'status' ? workflow.statuses.filter((entry) => !entry.archive) : field === 'type' ? workflow.types : workflow.priorities).map((entry) => entry.name);
  const valueRow = (field: 'status' | 'type' | 'priority', value: string, name: string): Entry => {
    const rowId = `${field}:${value}`;
    const present = item?.[field] === value;
    return writes({
      id: rowId,
      name,
      other: interaction(`item.${field}`).other,
      icon: <Icon glyph={field === 'status' ? workflow.status(value).glyph : field === 'type' ? workflow.type(value).glyph : Tag} />,
      current: present,
      detail: present ? 'now' : undefined,
      onRun: () => setValue(field, value, rowId)
    });
  };

  // The item of a step went away: the step ends and the list filters again.
  const gone = step !== null && !item;
  useEffect(() => {
    if (gone) setStep(null);
  }, [gone, setStep]);

  const copy = () => {
    close();
    void navigator.clipboard?.writeText(id).then(
      () => say({ message: `Copied ${id}.` }),
      (error: Error) => say({ message: `Could not copy: ${error.message}` })
    );
  };
  const scope = () =>
    leave(() => navigate({ to: '/items', search: (prev) => ({ ...viewToSearch({ ...searchToView(onItems ? search : {}, phone), scope: id }, phone, onItems ? prev : {}), item: onItems ? search.item : undefined }) }), focusMain);
  const edit = () => {
    requestEdit(id);
    // With the form of this item open, the focus goes back into it.
    if (onItems && search.item?.at(-1) === id) return leave(() => {}, () => document.querySelector<HTMLElement>('[data-swipe-direction] form input')?.focus());
    leave(() => (onItems ? undefined : navigate({ to: '/items' })));
  };

  const actions: Entry[] = item
    ? [
        row('item.scope', Focus, scope, refused('item.scope')),
        writes(row('item.status', Workflow, toStep('status'), { detail: item.status })),
        writes(row('item.type', Workflow, toStep('type'), { detail: item.type })),
        writes(row('item.priority', Workflow, toStep('priority'), { detail: item.priority ?? '' })),
        writes(row('item.parent', Workflow, toStep('parent'), noParent ? { off: noParent } : { detail: parent?.title })),
        writes(row('item.tags', Tags, toStep('tags'), { detail: item.tags.join(', ') })),
        writes(row('item.edit', Pencil, edit)),
        writes(row('item.complete', CircleCheckBig, () => leave(() => ask('complete', id)), refused('item.complete'))),
        writes(row('item.scrap', CircleX, () => leave(() => ask('scrap', id)), refused('item.scrap'))),
        row('copy.id', Copy, copy),
        writes(row('item.delete', Trash2, () => leave(() => ask('delete', id))))
      ]
    : [];

  let line: string | undefined;
  if (target.kind === 'none') line = NO_ITEM;
  else if (target.kind === 'selection') line = target.ids.length === 1 ? '1 item is selected: change it in the bar above the list.' : `${target.ids.length} items are selected: change them in the bar above the list.`;
  else if (!item) line = 'This item is gone.';

  // Without a target the group is one line; its actions are still found by name, off with the reason.
  const listed: InteractionId[] = ['item.scope', 'item.status', 'item.type', 'item.priority', 'item.parent', 'item.tags', 'item.edit', 'item.complete', 'item.scrap', 'copy.id', 'item.delete'];
  const typedReason = target.kind === 'none' ? NO_ITEM_TYPED : line;
  const absent: Entry[] = line ? listed.map((action) => row(action, Workflow, () => {}, { off: typedReason })) : [];

  const findable = (query: string): Entry[] => {
    if (line) return absent;
    const values =
      query.length < 2
        ? []
        : (['status', 'type', 'priority'] as const).flatMap((field) => valuesOf(field).map((value) => valueRow(field, value, `${interaction(`item.${field}`).label}: ${value}`)));
    return [...actions, ...values];
  };

  let view: PaletteItem['view'];
  if (step && item) {
    const label = interaction(`item.${step}`).label;
    const fits = (name: string) => matches(text, name);
    if (step === 'status' || step === 'type' || step === 'priority') {
      const rows = valuesOf(step).filter(fits).map((value) => valueRow(step, value, value));
      view = {
        step: { id: step, label, placeholder: `Choose a ${step}`, activeRowId: `${step}:${item[step]}` },
        heading: label,
        rows,
        empty: rows.length ? undefined : `No ${step} matches “${text}”.`
      };
    } else if (step === 'tags') {
      const toggle = (tag: string) => {
        const has = itemRow()?.tags.some((have) => same(have, tag));
        void commit(`tag:${tag}`, has ? { removeTags: [tag] } : { addTags: [tag] }, (_, left) => {
          if (left) return;
          setNote(`${has ? 'Removed' : 'Added'} “${tag}”.`);
          setText('');
        });
      };
      const tagRow = (tag: string): Entry => {
        const has = item.tags.some((have) => same(have, tag));
        return writes({ id: `tag:${tag}`, name: tag, icon: <Icon glyph={Tag} />, current: has, onRun: () => toggle(tag) });
      };
      const known = [...new Set([...item.tags, ...tagOptions(all.values())])];
      const rows = known.filter(fits).map(tagRow);
      const name = text.trim();
      if (name && !known.some((tag) => same(tag, name))) rows.push(writes({ id: `tag:${name}`, name: `Add “${name}” as a new tag`, icon: <Icon glyph={Check} />, onRun: () => toggle(name) }));
      view = { step: { id: step, label, placeholder: 'Add or remove a tag' }, heading: label, rows, foot: note };
    } else {
      const asked = text.trim() ? named : eligible;
      const fresh = asked.key === searchKey(text.trim() ? { eligibleParentFor: [id], search: text.trim() } : { eligibleParentFor: [id] });
      const found = asked.ids.flatMap((other) => all.get(other) ?? []);
      const move = (to: Row | null) => {
        if ((to?.id ?? null) === (item.parentId ?? null)) return close();
        change(`parent:${to?.id ?? ''}`, { parent: to?.id ?? '' }, to ? `Moved “${item.title}” to “${to.title}”.` : `Removed the parent of “${item.title}”.`);
      };
      const rows = found.slice(0, SHOWN_PARENTS).map((other) =>
        writes({
          id: `parent:${other.id}`,
          name: other.title,
          icon: <Icon glyph={workflow.type(other.type).glyph} />,
          meta: phone ? undefined : <Text variant="meta">{other.id}</Text>,
          current: other.id === item.parentId,
          detail: other.id === item.parentId ? 'now' : undefined,
          off: !fresh,
          onRun: () => move(other)
        })
      );
      if (item.parentId && !text.trim()) rows.unshift(writes({ id: 'parent:', name: 'No parent', onRun: () => move(null) }));
      const types = typesOf(eligible.ids, all, (name) => workflow.type(name).order);
      const shows = `Shows: ${types.join(', ') || 'nothing'}. ${leftOut(all.size, eligible.ids.length)}.`;
      view = {
        step: { id: step, label, placeholder: 'Search a parent' },
        heading: label,
        rows,
        empty: asked.error ?? (fresh && !rows.length ? `Nothing matches “${text}”.` : undefined),
        foot: !eligible.key ? undefined : found.length > SHOWN_PARENTS ? `${shows} ${found.length - SHOWN_PARENTS} more, type to narrow.` : shows
      };
    }
  }

  const context =
    target.kind === 'item' && item ? (
      <Stack gap={1}>
        <Stack direction="row" gap={2} align="center">
          <Text variant="meta">Acts on</Text>
          <StatusLabel status={item.status} />
          <Text variant="label" truncate title={item.title}>
            {item.title}
          </Text>
          <Text variant="meta">{item.id}</Text>
        </Stack>
        {blocked && <Text variant="meta">{blocked}</Text>}
      </Stack>
    ) : target.kind === 'selection' ? (
      <Text variant="meta">
        Acts on {target.ids.length} selected {target.ids.length === 1 ? 'item' : 'items'}
      </Text>
    ) : undefined;

  const notice = refusal ? (
    <Alert
      appearance="banner"
      actions={
        refusal.again && (
          <Button appearance="outline" size="small" onClick={refusal.again}>
            Apply again
          </Button>
        )
      }
    >
      {refusal.message}
    </Alert>
  ) : undefined;

  return {
    rows: line ? [{ id: 'item:none', name: line, off: true }] : actions,
    findable,
    context,
    notice,
    view,
    reset: () => {
      setSaving(null);
      setRefusal(null);
      setNote(undefined);
    }
  };
}
