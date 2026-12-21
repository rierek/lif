import { useId, type ReactElement, type ReactNode } from 'react';
import { Input } from '@base-ui/react/input';
import { Dialog } from '@/components/dialog/dialog';
import { Button } from '@/components/ui/button';
import { List } from '@/components/ui/list';
import { Text } from '@/components/ui/text';
import { TypeGlyph } from '@/components/item/type-glyph';
import { items } from '@/testing/items';

// Draft-only parts for the dialog questions (beans-d3bc, package D): Complete, Scrap, Delete and Empty trash on the FEK Dialog. They hold
// no write: a button closes the dialog and nothing else happens.

export type MainLook = 'framed' | 'filled';
export type DeleteLook = 'lists' | 'counts';

// The filled main button: the brand fill of the theme (`primary`), nothing new. Only the framed look is a registered Button appearance today.
export const FILLED = 'border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground';
// The same box drawn by tag name: there is no text field atom yet, so the draft draws the one native element it needs. The build brings the atom.
const TextArea = 'textarea';
const FIELD =
  'w-full min-w-0 rounded-md border border-border-strong bg-canvas px-3 py-2 text-sm text-text outline-none placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/** A dialog that opens from its `trigger`, or, without one, is open until `onClose`. */
interface Opening {
  trigger?: ReactElement;
  onClose?: () => void;
}
const opening = ({ trigger, onClose }: Opening) => (trigger ? { trigger } : { open: true, onOpenChange: (open: boolean) => !open && onClose?.() });

/** A label, the control and an optional hint the control is described by. */
function Field({ label, hint, children }: { label: string; hint?: string; children: (control: { id: string; describedBy: string | undefined }) => ReactNode }) {
  const id = useId();
  const hintId = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id}>
        <Text variant="label">{label}</Text>
      </label>
      {children({ id, describedBy: hint ? hintId : undefined })}
      {hint && (
        <Text variant="meta" id={hintId}>
          {hint}
        </Text>
      )}
    </div>
  );
}

/** Complete: an optional summary that goes to the end of the description, an optional commit. */
export function CompleteDialog({ title, main = 'framed', ...open }: { title: string; main?: MainLook } & Opening) {
  return (
    <Dialog
      {...opening(open)}
      size="sm"
      title="Complete item"
      description={title}
      footer={
        <>
          <Button appearance="ghost" onClick={open.onClose}>
            Cancel
          </Button>
          <Button appearance="outline" className={main === 'filled' ? FILLED : undefined} onClick={open.onClose}>
            Complete
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Summary" hint="Added to the end of the description.">
          {({ id, describedBy }) => <TextArea id={id} rows={4} aria-describedby={describedBy} className={FIELD} />}
        </Field>
        <Field label="Commit" hint="A git ref such as HEAD or a SHA.">
          {({ id, describedBy }) => <Input id={id} type="text" aria-describedby={describedBy} className={`${FIELD} h-(--control-height) py-0`} />}
        </Field>
      </div>
    </Dialog>
  );
}

/** Scrap: a reason is required; the button stays off until there is one. */
export function ScrapDialog({ title, main = 'framed', ...open }: { title: string; main?: MainLook } & Opening) {
  return (
    <Dialog
      {...opening(open)}
      size="sm"
      title="Scrap item"
      description={title}
      footer={
        <>
          <Button appearance="ghost" onClick={open.onClose}>
            Cancel
          </Button>
          <Button appearance="outline" className={main === 'filled' ? FILLED : undefined} onClick={open.onClose}>
            Scrap
          </Button>
        </>
      }
    >
      <Field label="Reason" hint="Required. Added to the end of the description.">
        {({ id, describedBy }) => <TextArea id={id} rows={4} required aria-describedby={describedBy} className={FIELD} />}
      </Field>
    </Dialog>
  );
}

const byId = (id: string) => items.find((row) => row.id === id)!;
/** What the sample delete changes: the item, the items that link to it and its attachments. */
const DELETED = byId('demo-f004');
const LINKS = [
  { row: byId('demo-t006'), how: 'its parent is this item' },
  { row: byId('demo-t007'), how: 'its parent is this item' },
  { row: byId('demo-b008'), how: 'its parent is this item' },
  { row: byId('demo-f005'), how: 'blocked by this item' }
];
const ATTACHMENTS = ['drawer-layout.png', 'review-notes.md'];

function LinkLine({ row, how }: (typeof LINKS)[number]) {
  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="flex h-5 items-center">
        <TypeGlyph type={row.type} />
      </span>
      <span className="grid min-w-0">
        <Text variant="body">{row.title}</Text>
        <span className="flex flex-wrap gap-x-2">
          <Text variant="id" tone="dim">
            {row.id}
          </Text>
          <Text variant="meta">{how}</Text>
        </span>
      </span>
    </span>
  );
}

const LINK_RULE = 'The links are removed from these items; children lose their parent. The links come back when the item is restored.';

/** The body of Delete with every link and attachment named in two lists. */
function DeleteLists() {
  return (
    <div className="grid gap-4">
      <Text variant="body">“{DELETED.title}” and its {ATTACHMENTS.length} attachments move to the trash. You can restore them there.</Text>
      <section className="grid gap-1">
        <Text variant="label" render={<h3 />}>
          Items that link to it ({LINKS.length})
        </Text>
        <List label="Items that link to it">
          {LINKS.map((link) => (
            <LinkLine key={link.row.id} {...link} />
          ))}
        </List>
        <Text variant="description">{LINK_RULE}</Text>
      </section>
      <section className="grid gap-1">
        <Text variant="label" render={<h3 />}>
          Attachments ({ATTACHMENTS.length})
        </Text>
        <List label="Attachments">
          {ATTACHMENTS.map((name) => (
            <Text key={name} variant="code">
              {name}
            </Text>
          ))}
        </List>
      </section>
    </div>
  );
}

const SUMMARY = 'text-sm text-text-muted cursor-pointer select-none hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/** The body of Delete as two sentences with the numbers; the names open on request. */
function DeleteCounts() {
  return (
    <div className="grid gap-3">
      <Text variant="body">“{DELETED.title}” moves to the trash. You can restore it there.</Text>
      <Text variant="body">
        {LINKS.length} items link to it and {ATTACHMENTS.length} attachments belong to it. The links are removed from those items and come back when you restore it.
      </Text>
      <details className="grid gap-2">
        <summary className={SUMMARY}>Show the items and attachments</summary>
        <List label="Items that link to it">
          {LINKS.map((link) => (
            <LinkLine key={link.row.id} {...link} />
          ))}
        </List>
        <List label="Attachments">
          {ATTACHMENTS.map((name) => (
            <Text key={name} variant="code">
              {name}
            </Text>
          ))}
        </List>
      </details>
    </div>
  );
}

/** Delete: moves into the trash; it names what links to the item and what is attached to it. */
export function DeleteDialog({ look, ...open }: { look: DeleteLook } & Opening) {
  return (
    <Dialog
      {...opening(open)}
      size="sm"
      title="Delete item"
      footer={
        <>
          <Button appearance="ghost" onClick={open.onClose}>
            Cancel
          </Button>
          <Button appearance="danger" className="border border-status-danger" onClick={open.onClose}>
            Move to trash
          </Button>
        </>
      }
    >
      {look === 'lists' ? <DeleteLists /> : <DeleteCounts />}
    </Dialog>
  );
}

/** Empty trash: the only step in the trash that cannot be undone. */
export function EmptyTrashDialog({ count, ...open }: { count: number } & Opening) {
  return (
    <Dialog
      {...opening(open)}
      size="sm"
      title="Empty the trash?"
      footer={
        <>
          <Button appearance="ghost" onClick={open.onClose}>
            Cancel
          </Button>
          <Button appearance="danger" className="border border-status-danger" onClick={open.onClose}>
            Empty trash
          </Button>
        </>
      }
    >
      <Text variant="body">
        {count} items and their attachments are deleted for good. This cannot be undone.
      </Text>
    </Dialog>
  );
}
