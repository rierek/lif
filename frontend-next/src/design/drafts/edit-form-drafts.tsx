import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Input } from '@base-ui/react/input';
import { Pencil } from 'lucide-react';
import { Dialog } from '@/components/dialog/dialog';
import { ItemContent } from '@/components/item-detail/item-content';
import { ItemMeta } from '@/components/item-detail/item-meta';
import { ItemMenu } from '@/components/item/item-menu';
import { TagList } from '@/components/item/tag-list';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { SideSheet } from '@/components/ui/side-sheet';
import { Text } from '@/components/ui/text';
import { CompleteDialog, DeleteDialog, FILLED, ScrapDialog } from './item-dialogs-drafts';
import {
  ConflictNotice,
  FIELD,
  ITEM,
  NAV,
  PARENT,
  ParentField,
  PillTags,
  PriorityMenu,
  StatusMenu,
  TypeMenu,
  useMenu,
  type Fields,
  type ParentRef
} from './drawer-edit-drafts';

// Draft-only parts for question 0 (beans-o0w9): edit in place, or in one form. The stage is the real side sheet with a pencil in the head and
// "Edit" first in the item menu; both switch the body to a form on the real parts. Nothing is written: Save changes the sample on the stage.

export type FormVariant = 'form' | 'quick';

type Draft = Fields & { parent: ParentRef | null };

const START: Draft = { type: ITEM.type, priority: ITEM.priority, status: ITEM.status, title: ITEM.title, tags: [...ITEM.tags], parent: { id: PARENT.id, title: PARENT.title } };
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/** A label above one control of the form; with `htmlFor` it labels a field, without it names the group of controls. */
function FormRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  const name = <Text variant="label">{label}</Text>;
  return htmlFor ? (
    <div className="grid gap-1">
      <label htmlFor={htmlFor}>{name}</label>
      {children}
    </div>
  ) : (
    <div role="group" aria-label={label} className="grid justify-items-start gap-1">
      {name}
      {children}
    </div>
  );
}

/** The editor of the description has its own item; the form keeps its place and says so. */
function DescriptionPlaceholder() {
  return (
    <div className="w-full rounded-md border border-dashed border-border-strong bg-inset px-3 py-4">
      <Text variant="description">Description – editor comes with beans-rx6c</Text>
    </div>
  );
}

interface FormProps {
  draft: Draft;
  variant: FormVariant;
  conflict: boolean;
  onChange: (patch: Partial<Draft>) => void;
  onSave: () => void;
  onCancel: () => void;
}

/** The edit form: every field of the item, the conflict banner on top, Save and Cancel pinned to the foot of the sheet. */
function EditForm({ draft, variant, conflict, onChange, onSave, onCancel }: FormProps) {
  const title = useId();
  return (
    <form
      aria-label="Edit item"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {conflict && <ConflictNotice look="inline" />}
      <FormRow label="Title" htmlFor={title}>
        <Input id={title} autoFocus value={draft.title} onChange={(event) => onChange({ title: event.target.value })} className={FIELD} />
      </FormRow>
      <FormRow label="Type">
        <TypeMenu form value={draft.type} onPick={(type) => onChange({ type })} />
      </FormRow>
      <FormRow label="Priority">
        <PriorityMenu form value={draft.priority} onPick={(priority) => onChange({ priority })} />
      </FormRow>
      {variant === 'form' && (
        <FormRow label="Status">
          <StatusMenu form value={draft.status} onPick={(status) => onChange({ status })} />
        </FormRow>
      )}
      <FormRow label="Tags">
        <PillTags tags={draft.tags} onChange={(tags) => onChange({ tags })} />
      </FormRow>
      <FormRow label="Parent">
        <ParentField parent={draft.parent} onChange={(parent) => onChange({ parent })} />
      </FormRow>
      <FormRow label="Description">
        <DescriptionPlaceholder />
      </FormRow>
      <div className="sticky -bottom-4 z-10 -mx-(--drawer-px,1rem) -mb-4 flex justify-end gap-2 border-t border-border bg-drawer px-(--drawer-px,1rem) py-3">
        <Button appearance="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" appearance="outline" className={FILLED} disabled={draft.title.trim() === ''}>
          Save
        </Button>
      </div>
    </form>
  );
}

interface StageProps {
  /** `form`: every field, status too, in the form. `quick`: status stays a one-click menu in the head and leaves the form. */
  variant: FormVariant;
  /**
   * Drawn at phone width (390 px) and a phone's height. It is the docked sheet in a narrow frame: the modal bottom sheet of a phone
   * would cover the whole docs page, and the content and form are the same.
   */
  phone?: boolean;
  /** The form is open when the stage starts. */
  editing?: boolean;
  /** The item changed on disk: the banner stands at the top of the form. */
  conflict?: boolean;
}

/**
 * The real side sheet with the edit form of question 0. View mode: the head is read only, with a pencil and the item menu; Edit is the first
 * entry of the menu. Edit mode: the body is the form; Escape or Cancel with changes asks "Discard changes?".
 */
export function EditFormStage({ variant, phone = false, editing = false, conflict = false }: StageProps) {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [saved, setSaved] = useState(START);
  const [draft, setDraft] = useState(START);
  const [mode, setMode] = useState<'view' | 'edit'>(editing ? 'edit' : 'view');
  const [asking, setAsking] = useState(false);
  // The heading takes the focus when the form closes, not when the stage opens.
  const [opened, setOpened] = useState(editing);
  const [dialog, setDialog] = useState<'complete' | 'scrap' | 'delete' | null>(null);
  const dirty = !same(draft, saved);
  const edit = () => {
    setOpened(true);
    setDraft(saved);
    setMode('edit');
  };
  const leave = () => {
    setDraft(saved);
    setAsking(false);
    setMode('view');
  };
  const cancel = () => (dirty ? setAsking(true) : leave());
  const actions = useMenu(setDialog, edit);
  const status = variant === 'quick' && <StatusMenu value={saved.status} onPick={(next) => setSaved({ ...saved, status: next })} />;
  const reading = mode === 'view';
  return (
    <>
      <div ref={setDock} style={{ '--dock-h': phone ? '44rem' : '34rem' } as CSSProperties} className={phone ? 'w-97.5 max-w-full' : 'w-[28rem] max-w-full'} />
      <SideSheet
        open={dock !== null}
        docked
        dock={dock}
        expanded={false}
        onExpandedChange={() => {}}
        onClose={() => !reading && cancel()}
        onClosed={() => {}}
        autoFocus={reading && opened}
        focusKey={mode}
        title={reading ? saved.title : 'Edit item'}
        lead={
          reading ? (
            <div className="flex flex-wrap items-start gap-x-1">
              <div className="min-w-0 flex-1">
                <ItemMeta id={ITEM.id} row={saved} />
              </div>
              <Button icon={Pencil} size="small" label="Edit item" onClick={edit} />
              <ItemMenu title={saved.title} actions={actions} size="small" />
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {status}
              <span className="ml-auto">
                <CopyButton text={ITEM.id} what="the id" />
              </span>
            </div>
          )
        }
        meta={
          reading ? (
            <div className="flex flex-wrap items-center gap-2">
              {status}
              <TagList tags={saved.tags} />
            </div>
          ) : (
            <Text variant="description">{saved.title}</Text>
          )
        }
      >
        {reading ? (
          <ItemContent id={ITEM.id} nav={NAV} />
        ) : (
          <EditForm
            draft={draft}
            variant={variant}
            conflict={conflict}
            onChange={(patch) => setDraft({ ...draft, ...patch })}
            onSave={() => {
              setSaved(draft);
              setMode('view');
            }}
            onCancel={cancel}
          />
        )}
      </SideSheet>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        size="sm"
        title="Discard changes?"
        description="The changes to this item are not saved."
        footer={
          <>
            <Button appearance="ghost" onClick={() => setAsking(false)}>
              Keep editing
            </Button>
            <Button appearance="danger" className="border border-status-danger" onClick={leave}>
              Discard
            </Button>
          </>
        }
      />
      {dialog === 'complete' && <CompleteDialog title={saved.title} main="filled" onClose={() => setDialog(null)} />}
      {dialog === 'scrap' && <ScrapDialog title={saved.title} main="filled" onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteDialog look="lists" onClose={() => setDialog(null)} />}
    </>
  );
}
