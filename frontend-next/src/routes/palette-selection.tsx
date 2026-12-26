import { Archive, CircleCheckBig, CircleX, Copy, Pencil, Tag, Trash2 } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { bulkChanges, onItems, previewText, type BulkField } from '@/components/bulk/bulk-model';
import { tagOptions } from '@/components/find/facet-state';
import { typesOf } from '@/components/item-picker/model';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import type { ItemFilter } from '@/graphql/writes/generated';
import type { BulkSelection } from '@/lib/bulk-selection';
import { interaction } from '@/lib/interactions';
import { matches } from '@/lib/palette';
import { itemWriter } from '@/lib/use-item-write';
import { searchKey, useItemSearch } from '@/lib/use-item-search';
import { useSnapshot } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { copyRows } from './palette-copy';
import { heldBack } from '@/lib/held-back';
import { FIELD_GLYPH, type Entry, type ItemStep, type PaletteItem } from './palette-item';

const SHOWN_PARENTS = 50;
const ONE_AT_A_TIME = 'Works on one item at a time.';
const OTHERS_ONE_AT_A_TIME = 'Other actions work on one item at a time.';

type PaletteSelectionProps = {
  /** The checked rows while the palette acts on them; `null` otherwise, and once none is checked. */
  selection: BulkSelection | null;
  text: string;
  step: ItemStep | null;
  setStep: (step: ItemStep | null) => void;
  /** Close the palette; the focus goes back to where it was. */
  close: () => void;
  /** After a write: the focus goes to the list if what had it left the view. */
  keepFocus: () => void;
  phone: boolean;
};

/**
 * The group Item of the palette for checked rows: status, type, priority, parent and tags of all of them. A pick is one write of the
 * bulk bar; the palette closes and the bar shows the result, the refusal and Undo.
 */
export function usePaletteSelection({ selection, text, step, setStep, close, keepFocus, phone }: PaletteSelectionProps): PaletteItem {
  const workflow = useWorkflow();
  const { rows: all } = useSnapshot();
  const rows = selection?.rows ?? [];
  const count = `${rows.length} selected ${rows.length === 1 ? 'item' : 'items'}`;

  // With nothing checked any more the step ends.
  const gone = step !== null && !selection;
  useEffect(() => {
    if (gone) setStep(null);
  }, [gone, setStep]);

  const ids = rows.map((row) => row.id);
  const filter: ItemFilter | undefined = step === 'parent' && selection ? { eligibleParentFor: ids } : undefined;
  const eligible = useItemSearch(filter);
  const asked: ItemFilter | undefined = filter && text.trim() ? { ...filter, search: text.trim() } : undefined;
  const named = useItemSearch(asked);

  const changes = (field: BulkField, value: string) => bulkChanges(rows, field, value, workflow.defaults.priority).length;
  const write = (field: BulkField, value: string) => {
    close();
    void selection?.write(field, value).then(keepFocus);
  };
  // One checked row that takes no write holds back all of them: the change is one call.
  const held = useSyncExternalStore(itemWriter.subscribe, () => rows.map((row) => heldBack(row.id)).find(Boolean));
  const reason = selection?.off ?? (selection ? held : undefined);
  // With nothing checked any more there is nothing to write, and the rows say so.
  const NONE_LEFT = 'Nothing is selected any more.';
  const off = selection ? !!reason : NONE_LEFT;
  /** A row that writes: off while nothing can be written (the reason stands once above) and when it would change nothing. */
  const writes = (entry: Entry, field: BulkField, value: string): Entry => {
    const n = changes(field, value);
    return { ...entry, detail: previewText(n, rows.length), off: off || n === 0 || entry.off, onRun: () => write(field, value) };
  };

  const valuesOf = (field: 'status' | 'type' | 'priority') =>
    (field === 'status' ? workflow.statuses.filter((entry) => !entry.archive) : field === 'type' ? workflow.types : workflow.priorities).map((entry) => entry.name);
  const valueRow = (field: 'status' | 'type' | 'priority', value: string, name: string): Entry =>
    writes(
      {
        id: `${field}:${value}`,
        name,
        other: interaction(`item.${field}`).other,
        icon: <Icon glyph={field === 'status' ? workflow.status(value).glyph : field === 'type' ? workflow.type(value).glyph : Tag} />
      },
      field,
      value
    );

  const actions: Entry[] = (['status', 'type', 'priority', 'parent', 'tags'] as const).map((next) => {
    const entry = interaction(`item.${next}`);
    // Off and found by its name, it holds the active place: Enter must not run a lesser match in its stead.
    return { id: `item.${next}`, name: entry.label, other: entry.other, icon: <Icon glyph={FIELD_GLYPH[next]} />, keyHint: entry.keys?.[0], off, hold: !!off, onRun: () => setStep(next) };
  });

  // Only the finished rows go into the archive.
  const finished = rows.filter((row) => workflow.status(row.status).archive).length;
  const unfinished = finished === 0 ? 'Only finished items can be archived.' : undefined;
  actions.push({
    id: 'item.archive',
    name: interaction('item.archive').label,
    other: interaction('item.archive').other,
    icon: <Icon glyph={Archive} />,
    detail: unfinished ?? previewText(finished, rows.length),
    off: off || unfinished !== undefined,
    hold: !!off || unfinished !== undefined,
    onRun: () => write('archived', 'true')
  });

  // Copy reads only: it stays on while nothing can be written.
  const copies = copyRows(selection?.rows.map((row) => row.id) ?? [], close);
  actions.push({ id: 'item.copy', name: interaction('item.copy').label, other: interaction('copy.id').other, icon: <Icon glyph={Copy} />, keyHint: 'y', onRun: () => setStep('copy') });

  /** The actions of one item, found by name so that typing one says why it is not here. */
  const single: Entry[] = (
    [
      ['item.delete', Trash2],
      ['item.complete', CircleCheckBig],
      ['item.scrap', CircleX],
      ['item.edit', Pencil],
      ['copy.id', Copy]
    ] as const
  ).map(([id, glyph]) => {
    const entry = interaction(id);
    return { id, name: entry.label, other: entry.other, icon: <Icon glyph={glyph} />, off: ONE_AT_A_TIME, hold: true };
  });

  const findable = (query: string): Entry[] => [
    ...actions,
    ...single,
    ...(query.length < 2 ? [] : copies),
    ...(query.length < 2
      ? []
      : (['status', 'type', 'priority'] as const).flatMap((field) => valuesOf(field).map((value) => valueRow(field, value, `${interaction(`item.${field}`).label}: ${value}`))))
  ];

  let view: PaletteItem['view'];
  if (step && selection) {
    const label = interaction(`item.${step}`).label;
    const fits = (name: string) => matches(text, name);
    if (step === 'copy') {
      const formats = copies.filter((entry) => fits(entry.name));
      view = { step: { id: step, label, placeholder: 'Choose a format' }, heading: label, rows: formats, empty: formats.length ? undefined : `No format matches “${text}”.` };
    } else if (step === 'status' || step === 'type' || step === 'priority') {
      const values = valuesOf(step).filter(fits).map((value) => valueRow(step, value, value));
      view = { step: { id: step, label, placeholder: `Choose a ${step}` }, heading: label, rows: values, empty: values.length ? undefined : `No ${step} matches “${text}”.` };
    } else if (step === 'tags') {
      const known = tagOptions(all.values());
      const present = tagOptions(rows);
      const name = text.trim();
      const add = (tag: string, title: string, id: string): Entry => writes({ id, name: title, icon: <Icon glyph={Tag} /> }, 'addTags', tag);
      const added = [...new Set([...present, ...known])].filter(fits).map((tag) => add(tag, tag, `tag:${tag}`));
      if (name && ![...present, ...known].some((tag) => tag.toLowerCase() === name.toLowerCase())) added.push(add(name, `Add “${name}” as a new tag`, `tag:${name}`));
      const removed = present.filter(fits).map(
        (tag): Entry => ({
          id: `untag:${tag}`,
          name: `Remove “${tag}”`,
          icon: <Icon glyph={Tag} />,
          detail: onItems(changes('removeTags', tag)),
          off,
          onRun: () => write('removeTags', tag)
        })
      );
      view = { step: { id: step, label, placeholder: 'Add or remove a tag' }, heading: label, rows: [...added, ...removed] };
    } else {
      const answer = asked ? named : eligible;
      const fresh = answer.key === searchKey(asked ?? filter);
      const found = answer.ids.flatMap((other) => all.get(other) ?? []);
      const parents = found.slice(0, SHOWN_PARENTS).map((other) =>
        writes(
          { id: `parent:${other.id}`, name: other.title, icon: <Icon glyph={workflow.type(other.type).glyph} />, meta: phone ? undefined : <Text variant="meta">{other.id}</Text>, waiting: !fresh },
          'parent',
          other.id
        )
      );
      if (!text.trim() && rows.some((row) => row.parentId)) parents.unshift(writes({ id: 'parent:', name: 'No parent' }, 'parent', ''));
      const types = typesOf(eligible.ids, all, (name) => workflow.type(name).order);
      view = {
        step: { id: step, label, placeholder: 'Search a parent' },
        heading: label,
        rows: parents,
        empty: answer.error ?? (fresh && !parents.length ? (text.trim() ? `Nothing matches “${text}”.` : 'No item can hold all checked items.') : undefined),
        foot: !eligible.key || !types.length ? undefined : `Shows: ${types.join(', ') || 'nothing'}.${found.length > SHOWN_PARENTS ? ` ${found.length - SHOWN_PARENTS} more, type to narrow.` : ''}`
      };
    }
  }

  return {
    rows: selection ? actions : [{ id: 'item:none', name: NONE_LEFT, off: true }],
    findable,
    foot: selection ? OTHERS_ONE_AT_A_TIME : undefined,
    context: selection && (
      <>
        <Stack direction="row" gap={2} align="center">
          <Text variant="meta" nowrap>
            Acts on
          </Text>
          <Text variant="label">{count}</Text>
        </Stack>
        {reason && <Text variant="meta">{reason}</Text>}
      </>
    ),
    view,
    reset: () => {}
  };
}
