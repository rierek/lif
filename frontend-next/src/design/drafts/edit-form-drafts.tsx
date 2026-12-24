import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Bold, ChevronDown, ChevronRight, Code, Heading, Italic, Link, List, ListChecks, ListOrdered, Pencil, Plus, Redo2, Strikethrough, TextQuote, Undo2, X } from 'lucide-react';
import { tagOptions } from '@/components/find/facet-state';
import { GatedMarkdown } from '@/components/item-detail/gated-markdown';
import { ItemMeta } from '@/components/item-detail/item-meta';
import { ItemEditForm } from '@/components/item-edit/item-edit-form';
import { ParentField } from '@/components/item-edit/parent-field';
import { TagPicker } from '@/components/item-edit/tag-picker';
import { ItemList } from '@/components/item/item-list';
import { PriorityLabel } from '@/components/item/priority-label';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import { DetailGrid } from '@/components/ui/detail-grid';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { SideSheet } from '@/components/ui/side-sheet';
import { SplitView } from '@/components/ui/split-view';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ValueMenu } from '@/components/ui/value-menu';
import type { ItemPatch } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { items } from '@/testing/items';

// Draft-only edit form looks (beans-rx6c). They compose the real side sheet, form, grid, fields and pickers. The text box with its row of
// buttons stands in for the Markdown editor, which is not in the repo yet. Save writes nothing: it keeps the values in this story.

/** Where the extra keys stand: under Parent, under the text, folded under Parent, or not in the form. */
export type KeysLook = 'side' | 'under' | 'folded' | 'none';

const ROW = items.find((row) => row.id === 'demo-t007')!;
const LIST = items.filter((row) => ['demo-f004', 'demo-t006', 'demo-t007', 'demo-b008', 'demo-f005', 'demo-t013', 'demo-e014', 'demo-m016'].includes(row.id));
const titleOf = (id: string) => items.find((row) => row.id === id)?.title ?? id;

const BODY = `The drawer shows one item beside the list. Reading a long description there is tiring.

Let the person widen the drawer to the whole page. The list comes back unchanged.

## Done when

- [x] Expand and Collapse stand in the head of the drawer
- [ ] The width holds while the person moves to the next item
- [ ] A phone keeps its sheet as it is

## Notes

The text column stops at a readable width. The facts stand at its right.`;

interface Values {
  title: string;
  type: string;
  priority: string;
  tags: readonly string[];
  parentId: string | null;
  body: string;
  keys: readonly { key: string; value: string; removed?: boolean }[];
}

const START: Values = {
  title: ROW.title,
  type: ROW.type,
  priority: ROW.priority,
  tags: ['web', 'a11y'],
  parentId: ROW.parentId ?? null,
  body: BODY,
  keys: [
    { key: 'goal', value: 'Long descriptions can be read without scrolling sideways' },
    { key: 'retries', value: '4' },
    { key: 'sprint', value: '2026-52' },
    { key: 'summary', value: 'Widen the drawer to the page' }
  ]
};

const TOOLS = [
  { label: 'Bold', icon: Bold },
  { label: 'Italic', icon: Italic },
  { label: 'Strikethrough', icon: Strikethrough },
  { label: 'Code', icon: Code },
  { label: 'Link', icon: Link },
  { label: 'Heading', icon: Heading },
  { label: 'Bulleted list', icon: List },
  { label: 'Numbered list', icon: ListOrdered },
  { label: 'Checklist', icon: ListChecks },
  { label: 'Quote', icon: TextQuote },
  { label: 'Undo', icon: Undo2 },
  { label: 'Redo', icon: Redo2 }
];

/** The stand-in for the editor: a row of format buttons that do nothing, and a plain text box. */
function Editor({ value, onChange, rows, oneRow = false }: { value: string; onChange: (value: string) => void; rows: number; oneRow?: boolean }) {
  return (
    <div className="grid w-full min-w-0 gap-2">
      <div role="toolbar" aria-label="Format" className={`flex gap-1 ${oneRow ? 'overflow-x-auto' : 'flex-wrap'}`}>
        {TOOLS.map((tool) => (
          <span key={tool.label} className="shrink-0">
            <Button appearance="outline" size={oneRow ? undefined : 'small'} icon={tool.icon} label={tool.label} />
          </span>
        ))}
      </div>
      <TextField aria-label="Description" rows={rows} value={value} onValueChange={onChange} />
    </div>
  );
}

/** The extra keys as rows of value boxes with ✕, and Undo until Save. */
function ExtraKeys({ keys, onChange }: { keys: Values['keys']; onChange: (keys: Values['keys']) => void }) {
  const set = (at: number, next: Partial<Values['keys'][number]>) => onChange(keys.map((entry, index) => (index === at ? { ...entry, ...next } : entry)));
  return (
    <div className="grid w-full gap-2">
      {keys.map(({ key, value, removed }, at) => (
        <div key={key} className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <Text variant="meta">{key}</Text>
            {!removed && <Button appearance="ghost" size="small" icon={X} label={`Remove key ${key}`} onClick={() => set(at, { removed: true })} />}
          </div>
          {removed ? (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <Text variant="description">Removed when you save.</Text>
              <Button appearance="link" size="small" label={`Keep key ${key}`} onClick={() => set(at, { removed: false })}>
                Undo
              </Button>
            </span>
          ) : (
            <TextField aria-label={key} rows={value.length > 30 ? 2 : 1} value={value} onValueChange={(next) => set(at, { value: next })} />
          )}
        </div>
      ))}
      <div>
        <Button appearance="outline" size="small" icon={Plus} onClick={() => onChange([...keys, { key: `key-${keys.length + 1}`, value: '' }])}>
          Add key
        </Button>
      </div>
    </div>
  );
}

interface DraftFormProps {
  values: Values;
  onChange: (patch: Partial<Values>) => void;
  onPatch: (patch: ItemPatch) => void;
  keys: KeysLook;
  /** The description: the box in the form, or only its first lines with a button that opens it. */
  description: 'box' | 'page';
  narrow: boolean;
  dirty: boolean;
  edge: 'docked' | 'edge';
  onText?: () => void;
  onOpenText: () => void;
  onSave: () => void;
  onCancel: () => void;
}

function DraftForm({ values, onChange, onPatch, keys, description, narrow, dirty, edge, onText, onOpenText, onSave, onCancel }: DraftFormProps) {
  const workflow = useWorkflow();
  const [open, setOpen] = useState(false);
  const extra = <ExtraKeys keys={values.keys} onChange={(next) => onChange({ keys: next })} />;
  const count = values.keys.filter((entry) => !entry.removed).length;
  return (
    <Form
      label="Edit item"
      edge={edge}
      onSubmit={onSave}
      onEscape={onCancel}
      actions={
        <>
          <span role="status" className="mr-auto self-center">
            <Text variant="meta">{dirty ? 'Not saved' : 'No changes'}</Text>
          </span>
          <Button onClick={onCancel}>Cancel</Button>
          <Button type="submit" appearance="primary" disabled={values.title.trim() === ''}>
            Save
          </Button>
        </>
      }
    >
      <DetailGrid
        lead={
          <FormField label="Title">{({ id }) => <TextField id={id} value={values.title} onValueChange={(title) => onChange({ title })} />}</FormField>
        }
        side={
          <Stack gap={4}>
            <FormField label="Type">
              <ValueMenu
                field="Type"
                appearance="outline"
                value={values.type}
                choices={workflow.types.map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))}
                onPick={(type) => onChange({ type })}
              >
                <TypeGlyph type={values.type} />
                {workflow.type(values.type).name}
              </ValueMenu>
            </FormField>
            <FormField label="Priority">
              <ValueMenu
                field="Priority"
                appearance="outline"
                value={values.priority}
                choices={workflow.priorities.map((entry) => ({ value: entry.name, label: entry.name }))}
                onPick={(priority) => onChange({ priority })}
              >
                <PriorityLabel priority={values.priority} salient />
              </ValueMenu>
            </FormField>
            <FormField label="Tags">
              <TagPicker tags={values.tags} options={tagOptions(items)} onPick={onPatch} />
            </FormField>
            <FormField label="Parent">
              <ParentField
                parent={values.parentId ? { id: values.parentId, title: titleOf(values.parentId) } : null}
                parentFor={{ items: ROW.id }}
                onPick={(parentId) => onChange({ parentId })}
                onRemove={() => onChange({ parentId: null })}
                onCreate={() => {}}
              />
            </FormField>
            {keys === 'side' && <FormField label="Extra keys">{extra}</FormField>}
            {keys === 'folded' && (
              <div className="grid justify-items-start gap-2">
                <Button appearance="link" size="small" icon={open ? ChevronDown : ChevronRight} aria-expanded={open} onClick={() => setOpen(!open)}>
                  Extra keys ({count})
                </Button>
                {open && extra}
              </div>
            )}
          </Stack>
        }
        main={
          <Stack gap={4}>
            {description === 'box' ? (
              // Escape in the text never cancels the form.
              <div onFocus={onText} onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}>
                <FormField label="Description">
                  <Editor value={values.body} onChange={(body) => onChange({ body })} rows={narrow ? 8 : 16} oneRow={narrow} />
                  <Text variant="meta">Markdown · 3 tasks, 1 done</Text>
                </FormField>
              </div>
            ) : (
              <FormField label="Description">
                <span className="line-clamp-3 whitespace-pre-wrap">
                  <Text variant="description">{values.body}</Text>
                </span>
                <Button appearance="outline" onClick={onOpenText}>
                  Open the text
                </Button>
              </FormField>
            )}
            {keys === 'under' && <FormField label="Extra keys">{extra}</FormField>}
          </Stack>
        }
      />
    </Form>
  );
}

/** Keeps what mounts with it from taking the focus: inert until its own effects (the title of the form takes the focus) have run. */
function Held({ hold, children }: { hold: boolean; children: ReactNode }) {
  const [held, setHeld] = useState(hold);
  useEffect(() => setHeld(false), []);
  return <div inert={held}>{children}</div>;
}

export interface EditStageProps {
  /** A story that opens in the form of today on the docs page: its title would take the focus and scroll the page to it. */
  held?: boolean;
  /** What the pencil does to the width: all of it at once, all of it on a click into the text, or nothing. */
  opens?: 'full' | 'onText' | 'beside';
  /** The form of today in place of the draft form. */
  today?: boolean;
  keys?: KeysLook;
  description?: 'box' | 'page';
  /** A 390 px wide phone with its sheet at the bottom. */
  phone?: boolean;
  /** The form is open when the story opens. */
  editing?: boolean;
}

/** The list with one item in its drawer: read it, press the pencil, write, Save. */
export function EditStage({ opens = 'full', today = false, keys = 'side', description = 'box', phone = false, editing: startEditing = false, held = false }: EditStageProps) {
  const workflow = useWorkflow();
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(true);
  const [saved, setSaved] = useState(START);
  const [draft, setDraft] = useState<Values | null>(startEditing ? START : null);
  const [expanded, setExpanded] = useState(startEditing && !today && opens === 'full' && !phone);
  // The width before the form opened; `null` once the person chose a width, which then stays.
  const [before, setBefore] = useState<boolean | null>(startEditing ? false : null);
  const [asking, setAsking] = useState(false);
  const [page, setPage] = useState(false);

  const values = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const change = (patch: Partial<Values>) => setDraft((now) => now && { ...now, ...patch });
  const patch = (next: ItemPatch) => {
    const { parent, title, type, priority } = next;
    const addTags = next.addTags ?? [];
    const removeTags = next.removeTags ?? [];
    setDraft(
      (now) =>
        now && {
          ...now,
          title: title ?? now.title,
          type: type ?? now.type,
          priority: priority ?? now.priority,
          parentId: parent === undefined ? now.parentId : parent || null,
          tags: [...now.tags.filter((tag) => !removeTags.includes(tag)), ...addTags]
        }
    );
  };
  const open = () => {
    setBefore(expanded);
    setDraft(saved);
    if (!today && !phone && opens === 'full') setExpanded(true);
  };
  const close = () => {
    setDraft(null);
    setAsking(false);
    setPage(false);
    if (before !== null) setExpanded(before);
  };
  const save = () => {
    if (draft) setSaved({ ...draft, keys: draft.keys.filter((entry) => !entry.removed && entry.value !== '') });
    close();
  };
  const cancel = () => (dirty ? setAsking(true) : close());
  const row = { ...ROW, title: saved.title, type: saved.type, priority: saved.priority, tags: [...saved.tags] };
  const entries = LIST.map((entry) => ({ row: entry.id === ROW.id ? row : entry }));

  const sheet = (
    <SideSheet
      open={shown && dock !== null}
      docked
      dock={dock}
      expanded={expanded}
      onExpandedChange={(next) => {
        setExpanded(next);
        setBefore(null);
      }}
      onClose={(how) => {
        if (!draft) return setShown(false);
        if (how === 'button' && !dirty) setShown(false);
        cancel();
      }}
      onClosed={() => {}}
      autoFocus={false}
      title={draft ? 'Edit item' : saved.title}
      lead={
        draft ? (
          <Stack direction="row" justify="between" align="center" gap={2} wrap>
            <ValueMenu field="Status" value={ROW.status} choices={workflow.statuses.filter((entry) => !entry.archive).map((entry) => ({ value: entry.name, label: entry.name, glyph: entry.glyph }))} disabled={dirty ? 'Save or cancel the changes of the form first.' : null} onPick={() => {}}>
              <StatusLabel status={ROW.status} />
            </ValueMenu>
            <CopyButton text={ROW.id} what="the id" />
          </Stack>
        ) : (
          <ItemMeta id={ROW.id} row={row} menu={<Button icon={Pencil} size="small" label="Edit item" onClick={open} />} />
        )
      }
      meta={draft ? <Text variant="description">{saved.title}</Text> : <StatusLabel status={ROW.status} />}
    >
      {!draft ? (
        <DetailGrid
          side={
            <DescriptionList>
              <DescriptionItem label="Parent">{saved.parentId ? titleOf(saved.parentId) : 'None'}</DescriptionItem>
              <DescriptionItem label="Tags">{saved.tags.join(', ')}</DescriptionItem>
              {keys !== 'none' &&
                saved.keys.map((entry) => (
                  <DescriptionItem key={entry.key} label={entry.key}>
                    {entry.value}
                  </DescriptionItem>
                ))}
            </DescriptionList>
          }
          main={<GatedMarkdown source={saved.body} loaded={new Set()} onLoad={() => {}} />}
        />
      ) : today ? (
        <Held hold={held}>
          <ItemEditForm
            values={values}
            parent={values.parentId ? { id: values.parentId, title: titleOf(values.parentId) } : null}
            parentFor={{ items: ROW.id }}
            tagOptions={tagOptions(items)}
            onChange={patch}
            onCreateParent={() => {}}
            onSave={save}
            onCancel={cancel}
          />
        </Held>
      ) : (
        <DraftForm
          values={values}
          onChange={change}
          onPatch={patch}
          keys={keys}
          description={description}
          narrow={phone || !expanded}
          dirty={dirty}
          edge="docked"
          onText={opens === 'onText' && !phone ? () => setExpanded(true) : undefined}
          onOpenText={() => setPage(true)}
          onSave={save}
          onCancel={cancel}
        />
      )}
    </SideSheet>
  );

  const discard: ReactNode = asking && <DiscardChangesDialog open onKeep={() => setAsking(false)} onDiscard={close} />;

  if (phone) {
    return (
      <div className="relative mx-auto h-211 w-97.5 overflow-hidden bg-shell">
        {!shown && <ItemList label="Items" entries={entries} onOpen={() => setShown(true)} />}
        {shown && <div aria-hidden className="absolute inset-0 bg-scrim" />}
        <div ref={setDock} inert={page} style={{ '--dock-h': '796px' } as CSSProperties} className="absolute inset-x-0 bottom-0" />
        {sheet}
        {page && (
          // The text over the whole screen; Done goes back to the form, which still holds the draft.
          <div role="dialog" aria-label="Description" className="absolute inset-0 z-50 flex flex-col gap-3 bg-drawer p-4">
            <Stack direction="row" justify="between" align="center" gap={2}>
              <Text variant="title">Description</Text>
              <Button appearance="primary" onClick={() => setPage(false)}>
                Done
              </Button>
            </Stack>
            <Editor value={values.body} onChange={(body) => change({ body })} rows={26} oneRow />
          </div>
        )}
        {discard}
      </div>
    );
  }
  return (
    <div className="min-h-[44rem]">
      <SplitView docked expanded={expanded} sideLabel="Item" sideHeight="42rem" sideRef={setDock} main={<ItemList label="Items" entries={entries} onOpen={() => setShown(true)} />} side={sheet} />
      {discard}
    </div>
  );
}
