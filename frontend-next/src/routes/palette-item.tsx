import { useNavigate, useRouter } from '@tanstack/react-router';
import { Archive, ArchiveRestore, ArrowUpDown, Check, CircleCheckBig, CircleDashed, CircleX, Copy, CornerLeftUp, Flag, Focus, Pencil, Shapes, SignalHigh, Tag, Tags, Trash2, Waves, Workflow, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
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
import { useArchivedTarget } from '@/lib/use-archived-target';
import { WRITES_OFF } from '@/lib/connection';
import { heldBack, holdUntilListed } from '@/lib/held-back';
import { openEdit } from '@/lib/item-keys';
import { allowed, ARCHIVED_REASON, interaction, noParentReason, type ActionTarget, type InteractionId, type ItemFacts } from '@/lib/interactions';
import type { ItemPatch, Row } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import type { FindingStep } from '@/lib/app-overlays';
import { movedOut, titleOf } from '@/lib/item-commands';
import { placeOff, PLACES } from '@/lib/move-actions';
import { orderConfig, siblingGroup, siblingPlaces } from '@/lib/order';
import { matches, shortTitle } from '@/lib/palette';
import { undoWrite, writeItem } from '@/lib/palette-write';
import { roadmapOff, scopableIds } from '@/lib/scope';
import { showInRoadmap } from '@/lib/show-in-roadmap';
import { showWaves } from '@/lib/show-waves';
import { itemWriter } from '@/lib/use-item-write';
import { searchKey, useItemSearch } from '@/lib/use-item-search';
import { useConnectionState, useSnapshot } from '@/lib/use-items';
import { searchToView, viewToSearch } from '@/lib/view-url';
import { useWorkflow } from '@/lib/workflow';
import type { ItemAsk } from './item-action-flow';
import { copyRows } from './palette-copy';

/** An action row and the names it is found by. */
export type Entry = CommandPaletteRow & { other?: string };

/** An ask of the flow without its opener, which is the palette's. */
type Asked = ItemAsk extends infer One ? (One extends ItemAsk ? Omit<One, 'opener'> : never) : never;

export type ItemStep = 'status' | 'type' | 'priority' | 'parent' | 'tags' | 'copy';

/** A message after the palette did something, with the way back where there is one. */
export type Said = { message: string; undo?: () => void };

const SHOWN_PARENTS = 50;
/** One icon per field, the same for one item and for checked rows. */
export const FIELD_GLYPH = { status: CircleDashed, type: Shapes, priority: SignalHigh, parent: Workflow, tags: Tags, copy: Copy } satisfies Record<ItemStep, LucideIcon>;
/** Why there is nothing to act on; a touch screen has no focus to speak of. */
export const noItem = (typed: boolean) => {
  if (window.matchMedia('(pointer: coarse)').matches) return 'Open an item to act on it.';
  return `Open an item or put the focus on a row ${typed ? 'first' : 'to act on it'}.`;
};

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
  /** Ask for what the item menus ask: their flow takes it. */
  ask: (asked: Asked) => void;
  /** The step was opened for a finding of the Problems page: see `FindingStep`. */
  finding?: FindingStep;
  /** The palette was opened at a step: called once the list shows the new parent, and again after its Undo. */
  onMoved?: (id: string) => void;
  say: (said: Said) => void;
  onItems: boolean;
  /** A page with the drawer and the edit form: Items or the Archive view. */
  onPage: boolean;
  search: Record<string, unknown> & { item?: readonly string[] };
  phone: boolean;
};

export interface PaletteItem {
  /** The rows of the group Item without text. */
  rows: Entry[];
  /** The rows a typed text may find: the actions, and the values of status, type and priority from two letters on. */
  findable: (query: string) => Entry[];
  /** The item in front of the person is archived: no list holds it. */
  archived?: boolean;
  /** What the rows act on, under the field. */
  context?: ReactNode;
  notice?: ReactNode;
  /** The step, its rows and what stands around them. */
  view?: { step: CommandPaletteStep; heading: string; rows: Entry[]; empty?: string; foot?: string };
  /** A line under the list outside a step. */
  foot?: string;
  /** Forget what the last opening or step said. */
  reset: () => void;
}

/** The group Item of the palette: what can be done with the one item in front of the person. */
export function usePaletteItem({ target, open, text, setText, step, setStep, focusMain, close, leave, ask, finding, onMoved, say, onItems, onPage, search, phone }: PaletteItemProps): PaletteItem {
  const navigate = useNavigate();
  const router = useRouter();
  const workflow = useWorkflow();
  const connection = useConnectionState();
  const { rows: all } = useSnapshot();
  const id = target.kind === 'item' ? target.id : '';
  const item: Row | undefined = all.get(id);
  // An archived item (in a drawer, on a card of Waves) is in no list: the server says what it is.
  const outside = useArchivedTarget(open && !item ? id : '');
  const kept = item ? undefined : outside.item;
  /** The write of the palette that is on its way, also after it was closed: its row says so and no other one writes. */
  const [sent, setSent] = useState<{ id: string; row: string } | null>(null);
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
    const mineSent = { id: now.id, row };
    setSent(mineSent);
    setRefusal(null);
    setNote(undefined);
    const mine = opening.current;
    const write = () => writeItem(itemWriter, now, patch);
    const written = await (patch.parent === undefined ? write() : holdUntilListed(now.id, write));
    const left = !isOpen.current || opening.current !== mine;
    setSent((current) => (current === mineSent ? null : current));
    if ('version' in written) return done(written, left);
    // The person left while the write ran: the refusal stays until it is dismissed, so no later message replaces it unseen.
    if (left) return addNotice(`“${now.title}”: ${written.message}`);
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
      onMoved?.(id);
      const undo = () => undoWrite(itemWriter, written, itemWriter.version(id) === undefined ? undefined : latest.current.get(id));
      say({
        message,
        // Held until the list shows the item where it was: only then can a card of the Board take the focus again.
        undo: finding && !finding.undone ? undefined : () => {
          // As for a move of the page (`lib/item-commands.ts`): a form opened meanwhile would send its text along.
          const held = heldBack(id);
          if (held) return say({ message: `Nothing was undone. ${held}` });
          void holdUntilListed(id, undo).then((result) => {
            say({ message: result });
            onMoved?.(id);
            finding?.undone?.();
          });
        }
      });
    });

  const saving = sent?.id === id ? sent.row : null;
  // While a write is out the writer holds an unsaved change: that is no form of the person. The palette's own shows on its row,
  // any other (an Undo, the status menu of the drawer) as the one line above.
  const taken = useSyncExternalStore(itemWriter.subscribe, () => (id ? heldBack(id) : undefined));
  const unsaved = saving ? undefined : taken;
  const blocked = connection !== 'live' ? WRITES_OFF[connection] : unsaved;
  const subject = item ?? kept;
  const facts: ItemFacts = {
    status: subject?.status ?? '',
    finished: subject ? workflow.status(subject.status).archive : false,
    archived: kept !== undefined,
    container: (kept?.children.length ?? 0) > 0 || scopableIds(all.values()).has(id)
  };

  /** A row that writes: off while nothing can be written (the reason stands once above), and while a write runs. */
  const writes = (entry: Entry): Entry => {
    if (saving === entry.id) return { ...entry, off: true, detail: 'Saving…' };
    if (blocked) return { ...entry, off: true };
    return saving ? { ...entry, off: true } : entry;
  };
  const row = (action: InteractionId, glyph: LucideIcon, onRun: () => void, more?: Partial<Entry>): Entry => {
    const entry = interaction(action);
    return { id: action, name: entry.label, other: entry.other, icon: <Icon glyph={glyph} />, keyHint: entry.keys?.[0], onRun, ...more };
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
    change(rowId, { [field]: value }, `Set ${field} of “${shortTitle(item.title)}” to ${value}.`);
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
      // A value found by typing names the present one: there is no list of values beside it.
      detail: present ? 'now' : name !== value && item?.[field] ? `now: ${item[field]}` : undefined,
      onRun: () => setValue(field, value, rowId)
    });
  };

  // The item of a step went away: the step ends and the list filters again. An archived item has the one step Copy.
  const gone = step !== null && !item && !(kept && step === 'copy');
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
    leave(() => navigate({ to: '/items', search: (prev) => ({ ...viewToSearch({ ...searchToView(onItems ? search : {}, phone), scope: id }, phone, onItems ? prev : {}), item: onPage ? search.item : undefined }) }), focusMain);
  const edit = () => leave(() => openEdit(router, id));
  const inRoadmap = () => leave(() => showInRoadmap(router, id, (status) => workflow.status(status).archive));

  /** The two ways into a finished status: each asks in a dialog of its own. */
  const closing: Entry[] = item
    ? [
        writes(row('item.complete', CircleCheckBig, () => leave(() => ask({ kind: 'complete', id })), refused('item.complete'))),
        writes(row('item.scrap', CircleX, () => leave(() => ask({ kind: 'scrap', id })), refused('item.scrap')))
      ]
    : [];

  const actions: Entry[] = item
    ? [
        row('item.scope', Focus, scope, refused('item.scope')),
        row('go.waves', Waves, () => leave(() => showWaves(router, id), focusMain), refused('go.waves')),
        writes(row('item.status', FIELD_GLYPH.status, toStep('status'), { detail: item.status })),
        writes(row('item.type', FIELD_GLYPH.type, toStep('type'), { detail: item.type })),
        writes(row('item.priority', FIELD_GLYPH.priority, toStep('priority'), { detail: item.priority ?? '' })),
        writes(row('item.parent', FIELD_GLYPH.parent, toStep('parent'), noParent ? { off: noParent } : { detail: parent?.title })),
        writes(row('item.tags', FIELD_GLYPH.tags, toStep('tags'), { detail: item.tags.join(', ') })),
        writes(row('item.edit', Pencil, edit)),
        ...closing,
        row('item.copy', Copy, toStep('copy'), { keyHint: 'y' }),
        row('copy.id', Copy, copy),
        writes(row('item.archive', Archive, () => leave(() => ask({ kind: 'archive', ids: [id] })), refused('item.archive'))),
        writes(row('item.delete', Trash2, () => leave(() => ask({ kind: 'delete', id }))))
      ]
    : [];
  const at = useMemo(() => (open && item ? siblingPlaces(siblingGroup(all, item, orderConfig(workflow))).get(id) : undefined), [open, item, all, workflow, id]);
  // The four places and "Out of its parent" are found by typing only: without a text the menu of the item has them.
  const places: Entry[] = item
    ? PLACES.map(([action, , position]) => {
        const off = placeOff(position, at);
        return writes(row(action, ArrowUpDown, () => leave(() => ask({ kind: 'place', id, position })), off ? { off } : undefined));
      }).concat(writes(row('item.unparent', CornerLeftUp, () => leave(() => ask({ kind: 'unparent', id })), item.parentId ? undefined : { off: 'It has no parent.' })))
    : [];
  // Like the places, found by typing: the menu of the item has it.
  const toRoadmap: Entry[] = item ? [row('item.in-roadmap', Flag, inRoadmap, { off: roadmapOff(id, all, workflow) })] : [];
  /** What an archived item offers: it reads, and it comes back. */
  const readOnly: Entry[] = kept
    ? [
        row('go.waves', Waves, () => leave(() => showWaves(router, id), focusMain), refused('go.waves')),
        row('item.copy', Copy, toStep('copy'), { keyHint: 'y' }),
        row('copy.id', Copy, copy),
        writes(row('item.unarchive', ArchiveRestore, () => leave(() => ask({ kind: 'unarchive', id, title: kept.title }))))
      ]
    : [];

  let line: string | undefined;
  if (target.kind === 'none') line = noItem(false);
  else if (!subject) line = outside.line;

  // Without a target the group is one line; its actions are still found by name, off with the reason.
  const listed: InteractionId[] = ['item.scope', 'item.in-roadmap', 'go.waves', 'item.status', 'item.type', 'item.priority', 'item.parent', 'item.first', 'item.up', 'item.down', 'item.last', 'item.unparent', 'item.tags', 'item.edit', 'item.complete', 'item.scrap', 'item.copy', 'copy.id', 'item.archive', 'item.unarchive', 'item.delete'];
  const typedReason = target.kind === 'none' ? noItem(true) : line;
  // Off and found by its name, an action holds the active place: Enter must not run a lesser match in its stead.
  const held = (entry: Entry): Entry => (entry.off ? { ...entry, hold: true } : entry);
  const off = (action: InteractionId, reason: string | undefined) => held(row(action, Workflow, () => {}, { off: reason }));
  const absent: Entry[] = line ? listed.map((action) => off(action, typedReason)) : [];

  const findable = (query: string): Entry[] => {
    if (line) return absent;
    const values =
      query.length < 2
        ? []
        : (['status', 'type', 'priority'] as const).flatMap((field) => valuesOf(field).map((value) => valueRow(field, value, `${interaction(`item.${field}`).label}: ${value}`)));
    // The writes an archived item has no use for are still found by name, off with the reason.
    const rows = kept ? [...readOnly, ...listed.filter((action) => !readOnly.some((entry) => entry.id === action) && action !== 'item.archive').map((action) => off(action, ARCHIVED_REASON))] : [...actions, ...toRoadmap, ...places];
    return [...rows.map(held), ...values, ...(query.length < 2 ? [] : copyRows([id], close))];
  };

  let view: PaletteItem['view'];
  const fits = (name: string) => matches(text, name);
  if (step === 'copy' && subject) {
    const label = interaction('item.copy').label;
    const rows = copyRows([id], close).filter((entry) => fits(entry.name));
    view = { step: { id: step, label, placeholder: 'Choose a format' }, heading: label, rows, empty: rows.length ? undefined : `No format matches “${text}”.` };
  } else if (step && step !== 'copy' && item) {
    const label = interaction(`item.${step}`).label;
    if (step === 'status' || step === 'type' || step === 'priority') {
      const values = valuesOf(step).filter(fits).map((value) => valueRow(step, value, value));
      // A status the project lacks may have meant a finished one, and the values offer none.
      const rows = step === 'status' && finding ? [...values, ...closing.filter((entry) => fits(entry.name))] : values;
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
        const write = (message: string) => change(`parent:${to?.id ?? ''}`, { parent: to?.id ?? '' }, message);
        if (to) return write(`Moved “${shortTitle(item.title)}” to “${shortTitle(to.title)}”.`);
        void titleOf(item.parentId!).then((from) => write(movedOut(item.title, from, item.parentId!)));
      };
      const rows = found.slice(0, SHOWN_PARENTS).map((other) =>
        writes({
          id: `parent:${other.id}`,
          name: other.title,
          icon: <Icon glyph={workflow.type(other.type).glyph} />,
          meta: phone ? undefined : <Text variant="meta">{other.id}</Text>,
          current: other.id === item.parentId,
          detail: other.id === item.parentId ? 'now' : undefined,
          waiting: !fresh,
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
    target.kind === 'item' && subject ? (
      <Stack gap={1}>
        <Stack direction="row" gap={2} align="center">
          <Text variant="meta" nowrap>
            Acts on
          </Text>
          <StatusLabel status={subject.status} decorative />
          <Text variant="label" clamp title={subject.title}>
            {subject.title}
          </Text>
          {/* A phone has no room for the ID beside the title, as in the search hits. */}
          {!phone && (
            <Text variant="meta" nowrap>
              {subject.id}
            </Text>
          )}
        </Stack>
        {kept && <Text variant="meta">{ARCHIVED_REASON}</Text>}
        {blocked && <Text variant="meta">{blocked}</Text>}
      </Stack>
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
    rows: line ? [{ id: 'item:none', name: line, off: true }] : kept ? readOnly : actions,
    archived: kept !== undefined,
    findable,
    context,
    notice,
    view,
    reset: () => {
      setRefusal(null);
      setNote(undefined);
    }
  };
}
