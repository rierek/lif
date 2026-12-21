import { useState, type CSSProperties, type ReactNode } from 'react';
import { Input } from '@base-ui/react/input';
import { ChevronDown, Pencil, Plus, Trash2, TriangleAlert, Unlink, X } from 'lucide-react';
import { Combobox } from '@/components/combobox/combobox';
import { Dialog } from '@/components/dialog/dialog';
import { CONFLICT_TEXTS } from '@/components/item-edit/conflict-banner-model';
import { lineDiff } from '@/components/item-edit/line-diff';
import { ItemContent } from '@/components/item-detail/item-content';
import { ItemLink } from '@/components/item-detail/item-link';
import { ItemMeta } from '@/components/item-detail/item-meta';
import { ItemSideSheet } from '@/components/item-detail/item-side-sheet';
import { Badge } from '@/components/ui/badge';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { DescriptionItem, DescriptionList } from '@/components/ui/description-list';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Icon } from '@/components/ui/icon';
import { List } from '@/components/ui/list';
import { Section } from '@/components/ui/section';
import { SideSheet } from '@/components/ui/side-sheet';
import { Text } from '@/components/ui/text';
import { ItemMenu } from '@/components/item/item-menu';
import { PriorityLabel } from '@/components/item/priority-label';
import { StatusLabel } from '@/components/item/status-label';
import { TagList } from '@/components/item/tag-list';
import { TypeGlyph } from '@/components/item/type-glyph';
import type { Glyph } from '@/lib/glyphs';
import type { ItemAction } from '@/lib/item-actions';
import { useWorkflow } from '@/lib/workflow';
import { items } from '@/testing/items';
import { CompleteDialog, DeleteDialog, ScrapDialog } from './item-dialogs-drafts';

// Draft-only parts for the drawer questions (beans-d3bc, package D). They compose the real sheet, content, buttons and menus. Nothing
// here writes: every control keeps its value in local state, so a click shows the look and the flow, never changes data.

/** The sample item of every drawer stage: type, priority, one tag, a parent chain of two, one blocked item. */
export const ITEM = items.find((row) => row.id === 'demo-t007')!;
/** The tags a person may add: the tags of the store. */
export const ALL_TAGS = ['web', 'design', 'release', 'a11y', 'docs', 'perf'];

export const NAV = { href: (id: string) => `#${id}`, open: () => {}, scope: () => {} };
const none = () => {};
const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const FIELD =
  'h-(--control-height) w-full min-w-0 rounded-md border border-border-strong bg-canvas px-3 text-sm text-text outline-none placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

export type HeadLook = 'today' | 'quiet' | 'visible';
export type TagLook = 'today' | 'pills' | 'field';
export type ConflictLook = 'inline' | 'dialog';

/** A value of the head: its name, the glyph in the menu and the picture on the button. */
interface Choice {
  name: string;
  glyph?: Glyph;
}

/**
 * One value (type, priority or status) as a button that opens the list of its values. In the head it is a small ghost button; with `form`
 * it is a framed button of the normal height, as a field of the edit form.
 */
export function ValueMenu({ field, value, choices, show, look, form = false, onPick }: { field: string; value: string; choices: readonly Choice[]; show: ReactNode; look: HeadLook; form?: boolean; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        render={
          <Button appearance={form ? 'outline' : 'ghost'} size={form ? 'default' : 'small'} label={`${field}: ${value}`}>
            {show}
            {look === 'visible' && <Icon glyph={ChevronDown} size="small" />}
          </Button>
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          label={field}
          value={value}
          onValueChange={(next) => {
            onPick(next);
            setOpen(false);
          }}
        >
          {choices.map((choice) => (
            <DropdownMenuRadioItem key={choice.name} value={choice.name} glyph={choice.glyph}>
              {choice.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface Fields {
  type: string;
  priority: string;
  status: string;
  title: string;
  tags: string[];
}

interface MenuProps {
  value: string;
  look?: HeadLook;
  form?: boolean;
  onPick: (value: string) => void;
}

export function TypeMenu({ value, look = 'visible', form, onPick }: MenuProps) {
  const workflow = useWorkflow();
  return (
    <ValueMenu
      field="Type"
      value={value}
      choices={workflow.types}
      look={look}
      form={form}
      onPick={onPick}
      show={
        <span className="inline-flex items-center gap-1.5">
          <TypeGlyph type={value} />
          {workflow.type(value).name}
        </span>
      }
    />
  );
}

export function PriorityMenu({ value, look = 'visible', form, onPick }: MenuProps) {
  const workflow = useWorkflow();
  return <ValueMenu field="Priority" value={value} choices={workflow.priorities} look={look} form={form} onPick={onPick} show={<PriorityLabel priority={value} salient />} />;
}

/** Completed and Scrapped go through their dialogs (they ask for a summary or a reason), so the menu offers the open statuses. */
export function StatusMenu({ value, look = 'visible', form, onPick }: MenuProps) {
  const workflow = useWorkflow();
  return <ValueMenu field="Status" value={value} choices={workflow.statuses.filter((status) => !status.archive)} look={look} form={form} onPick={onPick} show={<StatusLabel status={value} />} />;
}

/** The line above the title with editable type, priority and status; `look` sets how a person sees that they can edit. */
function EditableLine({ fields, look, set, menu }: { fields: Fields; look: Exclude<HeadLook, 'today'>; set: (patch: Partial<Fields>) => void; menu: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
      <TypeMenu value={fields.type} look={look} onPick={(type) => set({ type })} />
      <PriorityMenu value={fields.priority} look={look} onPick={(priority) => set({ priority })} />
      <StatusMenu value={fields.status} look={look} onPick={(status) => set({ status })} />
      <span className="ml-auto flex items-center gap-1">
        <CopyButton text={ITEM.id} what="the id" />
        {menu}
      </span>
    </div>
  );
}

/** The title as a heading with an edit button; a click on the button turns the heading into a field. Enter saves, Escape cancels. */
function EditableTitle({ title, look, onSave }: { title: string; look: Exclude<HeadLook, 'today'>; onSave: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(title);
  const finish = (save: boolean) => {
    if (save && text.trim() !== '') onSave(text.trim());
    else setText(title);
    setEditing(false);
  };
  if (editing) {
    return (
      <Input
        aria-label="Title"
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finish(true);
          if (event.key === 'Escape') finish(false);
        }}
        className={FIELD}
      />
    );
  }
  return (
    <span className="group/title">
      {title}{' '}
      <Button
        icon={Pencil}
        size="small"
        label="Edit title"
        onClick={() => setEditing(true)}
        // Quiet: the pencil shows for the pointer and the keyboard only. Visible: it is always there, so a touch screen finds it too.
        className={look === 'quiet' ? 'sr-only focus-visible:not-sr-only group-hover/title:not-sr-only' : undefined}
      />
    </span>
  );
}

/** The tags with a way to take one away (an x in the pill) and one to add (a button that turns into the tag field). */
export function PillTags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [adding, setAdding] = useState(false);
  const add = (tag: string) => {
    const name = tag.trim();
    if (name !== '' && !tags.some((have) => sameTag(have, name))) onChange([...tags, name]);
    setAdding(false);
  };
  return (
    <List direction="row" label="Tags">
      {tags.map((tag) => (
        <Badge key={tag} appearance="pill">
          {tag}
          <Button icon={X} size="small" label={`Remove tag ${tag}`} onClick={() => onChange(tags.filter((have) => have !== tag))} className="-my-1 -mr-1.5" />
        </Badge>
      ))}
      {adding ? (
        <span className="flex items-center gap-1">
          <span className="w-44">
            <Combobox
              aria-label="Add a tag"
              autoFocus
              placeholder="Tag name"
              items={ALL_TAGS.filter((tag) => !tags.some((have) => sameTag(have, tag)))}
              value={null}
              onValueChange={(tag) => tag && add(tag)}
              itemLabel={(tag) => tag}
              itemKey={(tag) => tag}
              onCreate={add}
              labels={{ create: (text) => `Add “${text}” as a new tag` }}
            />
          </span>
          <Button icon={X} size="small" label="Cancel adding a tag" onClick={() => setAdding(false)} />
        </span>
      ) : (
        <Button icon={Plus} size="small" appearance="outline" onClick={() => setAdding(true)}>
          Add tag
        </Button>
      )}
    </List>
  );
}

/** The tags as one tag field that is always there: chosen tags as chips, a place to type, the list of the store's tags. */
function FieldTags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  return (
    <Combobox<string>
      multiple
      aria-label="Tags"
      placeholder="Add a tag"
      items={ALL_TAGS}
      value={tags}
      onValueChange={onChange}
      itemLabel={(tag) => tag}
      itemKey={(tag) => tag}
      onCreate={(text) => !tags.some((have) => sameTag(have, text)) && onChange([...tags, text])}
      labels={{ create: (text) => `Add “${text}” as a new tag` }}
    />
  );
}

/** The item menu of the proposal: Complete, Scrap and Delete join Scope; each opens its dialog (draft dialogs, nothing is written). With `edit`, Edit comes first. */
export function useMenu(open: (kind: 'complete' | 'scrap' | 'delete') => void, edit?: () => void): ItemAction[] {
  const workflow = useWorkflow();
  const archive = workflow.statuses.filter((status) => status.archive);
  return [
    ...(edit ? [{ id: 'edit', label: 'Edit', glyph: Pencil, run: edit }] : []),
    { id: 'complete', label: 'Complete', glyph: archive[0]!.glyph, run: () => open('complete') },
    { id: 'scrap', label: 'Scrap', glyph: (archive[1] ?? archive[0])!.glyph, run: () => open('scrap') },
    { id: 'delete', label: 'Delete', glyph: Trash2, appearance: 'danger', run: () => open('delete') }
  ];
}

const DISK_BODY = 'Let the drawer take the full width of the page.\nKeep the list visible on a wide screen.\nClose with Escape.';
const PENDING_BODY = 'Let the drawer take the full width of the page.\nHide the list while it is expanded.\nClose with Escape.\nGo back to the old width on collapse.';
const SHORT = [
  { label: 'Title', disk: 'Expand the drawer to the full width', pending: ITEM.title },
  { label: 'Tags', disk: 'web', pending: 'web, a11y' }
];
const OPS = lineDiff(DISK_BODY, PENDING_BODY).ops;
const TONE = { same: '', removed: 'bg-status-danger-soft', added: 'bg-status-success-soft' } as const;
const MARK = { same: ' ', removed: '−', added: '+' } as const;

function DiffLines({ keep }: { keep: (kind: 'same' | 'removed' | 'added') => boolean }) {
  return (
    <ul className="grid rounded-sm border border-border bg-canvas">
      {OPS.filter((op) => keep(op.kind)).map((op, index) => (
        <li key={index} className={`flex gap-2 px-2 py-0.5 ${TONE[op.kind]}`}>
          <Text variant="code" aria-hidden>
            {MARK[op.kind]}
          </Text>
          <span className="min-w-0 wrap-anywhere">
            <Text variant="code">{op.text}</Text>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The change view in the drawer: the short fields side by side in a line, the description as one run of lines. */
function InlineDifferences() {
  return (
    <div className="grid gap-3 border-t border-border pt-3">
      {SHORT.map((row) => (
        <div key={row.label} className="grid gap-1">
          <Text variant="label">{row.label}</Text>
          <Text variant="description">{CONFLICT_TEXTS.disk}: {row.disk}</Text>
          <Text variant="body">{CONFLICT_TEXTS.pending}: {row.pending}</Text>
        </div>
      ))}
      <div className="grid gap-1">
        <Text variant="label">Description</Text>
        <DiffLines keep={() => true} />
      </div>
    </div>
  );
}

/** The change view in a dialog: the disk and the person's text in two columns, one run of lines each. */
function DialogDifferences() {
  return (
    <div className="grid gap-4">
      {SHORT.map((row) => (
        <div key={row.label} className="grid grid-cols-2 gap-4">
          <div className="grid gap-1">
            <Text variant="label">{row.label}: {CONFLICT_TEXTS.disk}</Text>
            <Text variant="body">{row.disk}</Text>
          </div>
          <div className="grid gap-1">
            <Text variant="label">{row.label}: {CONFLICT_TEXTS.pending}</Text>
            <Text variant="body">{row.pending}</Text>
          </div>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-4">
        <div className="grid content-start gap-1">
          <Text variant="label">Description: {CONFLICT_TEXTS.disk}</Text>
          <DiffLines keep={(kind) => kind !== 'added'} />
        </div>
        <div className="grid content-start gap-1">
          <Text variant="label">Description: {CONFLICT_TEXTS.pending}</Text>
          <DiffLines keep={(kind) => kind !== 'removed'} />
        </div>
      </div>
    </div>
  );
}

/**
 * The conflict banner above the content of the drawer. In the drawer the differences open under the buttons; in the dialog they open in
 * a wide dialog with the disk and the person's text in two columns.
 */
export function ConflictNotice({ look }: { look: ConflictLook }) {
  const [shown, setShown] = useState(false);
  const [dialog, setDialog] = useState(false);
  const close = () => {
    setShown(false);
    setDialog(false);
  };
  return (
    <section aria-label="Conflict" className="mb-4 grid gap-3 rounded-md border border-status-warning bg-status-warning-soft p-3">
      <div className="flex items-start gap-2">
        <span className="flex h-5 items-center text-status-warning">
          <Icon glyph={TriangleAlert} />
        </span>
        <div className="grid gap-0.5">
          <Text variant="label">{CONFLICT_TEXTS.headline}</Text>
          <Text variant="body">{CONFLICT_TEXTS.detail}</Text>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button appearance="outline" onClick={close}>
          {CONFLICT_TEXTS.reload}
        </Button>
        <Button appearance="outline" aria-expanded={look === 'inline' ? shown : undefined} onClick={() => (look === 'inline' ? setShown(!shown) : setDialog(true))}>
          {look === 'inline' && shown ? CONFLICT_TEXTS.hideDifferences : CONFLICT_TEXTS.showDifferences}
        </Button>
        <Button appearance="outline" onClick={close}>
          {CONFLICT_TEXTS.keepMine}
        </Button>
      </div>
      {look === 'inline' && shown && <InlineDifferences />}
      {look === 'dialog' && (
        <Dialog
          open={dialog}
          onOpenChange={setDialog}
          size="lg"
          title="What changed"
          description="The item changed on disk after you opened it. These fields differ."
          footer={
            <>
              <Button appearance="outline" onClick={close}>
                {CONFLICT_TEXTS.reload}
              </Button>
              <Button appearance="outline" onClick={close}>
                {CONFLICT_TEXTS.keepMine}
              </Button>
            </>
          }
        >
          <DialogDifferences />
        </Dialog>
      )}
    </section>
  );
}

interface StageProps {
  head?: HeadLook;
  tags?: TagLook;
  /** The item menu in the head (the proposal), with its three dialogs. */
  menu?: boolean;
  conflict?: ConflictLook;
}

/**
 * The real side sheet docked in a column of its own, with the content of the sample item. `head`, `tags`, `menu` and `conflict` switch
 * the draft part on; with none of them it is the sheet of today.
 */
export function SheetStage({ head = 'today', tags = 'today', menu = false, conflict }: StageProps) {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [fields, setFields] = useState<Fields>({ type: ITEM.type, priority: ITEM.priority, status: ITEM.status, title: ITEM.title, tags: [...ITEM.tags] });
  const [dialog, setDialog] = useState<'complete' | 'scrap' | 'delete' | null>(null);
  const actions = useMenu(setDialog);
  const set = (patch: Partial<Fields>) => setFields((previous) => ({ ...previous, ...patch }));
  const kebab = menu ? <ItemMenu title={fields.title} actions={actions} size="small" /> : null;
  const sheet = { open: dock !== null, docked: true, dock, expanded: false, onExpandedChange: none, onClose: none, onClosed: none, autoFocus: false };
  const content = (
    <>
      {conflict && <ConflictNotice look={conflict} />}
      <ItemContent id={ITEM.id} nav={NAV} />
    </>
  );
  const plain = head === 'today' && tags === 'today' && !menu && !conflict;
  return (
    <>
      <div ref={setDock} style={{ '--dock-h': '34rem' } as CSSProperties} className="w-[28rem] max-w-full" />
      {plain ? (
        <ItemSideSheet id={ITEM.id} {...sheet}>
          {content}
        </ItemSideSheet>
      ) : (
        <SideSheet
          {...sheet}
          focusKey={ITEM.id}
          title={head === 'today' ? fields.title : <EditableTitle key={fields.title} title={fields.title} look={head} onSave={(title) => set({ title })} />}
          lead={
            head === 'today' ? (
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <ItemMeta id={ITEM.id} row={fields} />
                </div>
                {kebab}
              </div>
            ) : (
              <EditableLine fields={fields} look={head} set={set} menu={kebab} />
            )
          }
          meta={tags === 'pills' ? <PillTags tags={fields.tags} onChange={(next) => set({ tags: next })} /> : tags === 'field' ? <FieldTags tags={fields.tags} onChange={(next) => set({ tags: next })} /> : <TagList tags={fields.tags} />}
        >
          {content}
        </SideSheet>
      )}
      {dialog === 'complete' && <CompleteDialog title={fields.title} onClose={() => setDialog(null)} />}
      {dialog === 'scrap' && <ScrapDialog title={fields.title} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteDialog look="lists" onClose={() => setDialog(null)} />}
    </>
  );
}

/** The ancestors of the sample item above its parent: milestone and epic. */
export const TRAIL = [
  { id: 'demo-m001', label: items.find((row) => row.id === 'demo-m001')!.title },
  { id: 'demo-e002', label: items.find((row) => row.id === 'demo-e002')!.title }
];
export const PARENT = items.find((row) => row.id === 'demo-f004')!;
/** Whatever may be a parent of a task: a milestone, an epic or a feature. */
const CANDIDATES = items.filter((row) => ['demo-m001', 'demo-e002', 'demo-e003', 'demo-f004', 'demo-f005', 'demo-f011', 'demo-e014'].includes(row.id));
type Candidate = (typeof CANDIDATES)[number];

function ParentSearch({ onPick, onCreate }: { onPick: (row: Candidate) => void; onCreate: (title: string) => void }) {
  const workflow = useWorkflow();
  const made = workflow.types.find((type) => type.rank === 3)?.name ?? '';
  return (
    <Combobox
      aria-label="Parent"
      autoFocus
      placeholder="Search for a parent"
      items={CANDIDATES}
      value={null}
      onValueChange={(row) => row && onPick(row)}
      itemLabel={(row) => row.title}
      itemKey={(row) => row.id}
      itemDetail={(row) => row.id}
      onCreate={onCreate}
      labels={{ create: (text) => `Create “${text}” as ${made}` }}
    />
  );
}

export interface ParentRef {
  id: string;
  title: string;
}

/** The parent as a trail and a link with Change and Remove; Change turns the row into a search field (with create-new). */
export function ParentField({ parent, onChange }: { parent: ParentRef | null; onChange: (parent: ParentRef | null) => void }) {
  const [picking, setPicking] = useState(false);
  const pick = (next: ParentRef | null) => {
    onChange(next);
    setPicking(false);
  };
  if (picking) {
    // Escape cancels with the keyboard. While the list is open the combobox hides the rest of the drawer from assistive
    // technology, so the pointer's Cancel is no tab stop.
    return (
      <div
        className="grid gap-2"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          setPicking(false);
        }}
      >
        <ParentSearch onPick={pick} onCreate={(title) => pick({ id: 'new-item', title })} />
        <Button appearance="link" size="small" tabIndex={-1} onClick={() => setPicking(false)}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      {parent && <Breadcrumb label="Ancestors" items={TRAIL} />}
      {parent ? (
        <ItemLink nav={NAV} id={parent.id} title={parent.title}>
          {parent.title}
        </ItemLink>
      ) : (
        <Text variant="description">No parent</Text>
      )}
      <span className="flex items-center gap-3">
        <Button appearance="link" size="small" aria-label="Change parent" onClick={() => setPicking(true)}>
          {parent ? 'Change' : 'Set parent'}
        </Button>
        {parent && (
          <Button appearance="link" size="small" aria-label="Remove parent" onClick={() => pick(null)}>
            Remove
          </Button>
        )}
      </span>
    </div>
  );
}

type ParentLook = 'today' | 'inline' | 'dialog';

/** The Properties block of the drawer with the Parent row in one of three forms; picking or creating a parent changes the shown title only. */
export function ParentStage({ look }: { look: ParentLook }) {
  const [parent, setParent] = useState<{ id: string; title: string } | null>(PARENT);
  const [picking, setPicking] = useState(false);
  const pick = (next: { id: string; title: string } | null) => {
    setParent(next);
    setPicking(false);
  };
  const link = parent && (
    <ItemLink nav={NAV} id={parent.id} title={parent.title}>
      {parent.title}
    </ItemLink>
  );
  return (
    <div className="w-[26rem] max-w-full rounded-md border border-border bg-drawer p-4 text-text">
      <Section title="Properties">
        <DescriptionList>
          <DescriptionItem label="Status">
            <StatusLabel status={ITEM.status} size="large" />
          </DescriptionItem>
          <DescriptionItem label="Parent" testId="parent">
            {look === 'today' ? (
              <>
                <Breadcrumb label="Ancestors" items={TRAIL} />
                {link}
              </>
            ) : look === 'inline' ? (
              <ParentField parent={parent} onChange={setParent} />
            ) : (
              <div className="grid gap-1">
                {parent && <Breadcrumb label="Ancestors" items={TRAIL} />}
                {link ?? <Text variant="description">No parent</Text>}
                <span className="flex items-center gap-3">
                  <Button appearance="link" size="small" aria-label="Change parent" onClick={() => setPicking(true)}>
                    {parent ? 'Change' : 'Set parent'}
                  </Button>
                </span>
              </div>
            )}
          </DescriptionItem>
        </DescriptionList>
      </Section>
      {look === 'dialog' && (
        <Dialog
          open={picking}
          onOpenChange={setPicking}
          size="sm"
          title="Change parent"
          description="Only items that may hold this one are listed."
          footer={
            <Button appearance="outline" onClick={() => setPicking(false)}>
              Cancel
            </Button>
          }
        >
          <div className="grid gap-3">
            <ParentSearch onPick={pick} onCreate={(title) => pick({ id: 'new-item', title })} />
            <Button appearance="outline" icon={Unlink} onClick={() => pick(null)}>
              No parent
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
