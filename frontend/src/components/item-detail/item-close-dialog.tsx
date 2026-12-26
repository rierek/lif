import { useId, useRef, useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DiscardChangesDialog } from '@/components/ui/discard-changes-dialog';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { RESTORED } from '@/components/item-edit/form-state';
import { type CloseCopy, closeId, readCopy, useFormCopy } from '@/lib/form-copy';
import { ConflictError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { useItem } from '@/lib/use-items';
import { useUnsaved } from '@/lib/page-check';
import { useWorkflow } from '@/lib/workflow';

/** Which close: Complete (an optional summary and commit) or Scrap (a reason). */
export type CloseKind = 'complete' | 'scrap';

const COPY = {
  complete: { title: 'Complete item', action: 'Complete' },
  scrap: { title: 'Scrap item', action: 'Scrap' }
} as const;

type ItemCloseDialogProps = {
  /** The item to close. The dialog is open while it is mounted. */
  id: string;
  /** Complete or Scrap. */
  kind: CloseKind;
  /** Cancel, Escape, the Close button or a press outside: nothing was written. */
  onClose: () => void;
  /** The server wrote the status and the section text. The host closes the dialog and puts the focus where it belongs. */
  onDone: () => void;
};

/**
 * Complete or Scrap of one item (owner pick: the main button filled). The person types the text; the server trims it and writes the status
 * and the section (`## Summary of Changes`, `## Reason for Scrapping`, D95). The write is based on the item as the dialog opened. A refusal
 * keeps the dialog and the typed text and shows the server's message; a conflict says so and relabels the button, which then sends with the
 * item as it is now. An item that is closed already (a write whose answer got lost, or another writer) takes no second section text.
 * Typed text is kept as in the edit form (`lib/form-copy`): a reload brings it back and says so, and closing asks before it goes.
 */
export function ItemCloseDialog({ id, kind, onClose, onDone }: ItemCloseDialogProps) {
  const { title, action } = COPY[kind];
  const formId = useId();
  const row = useItem(id);
  const copyId = closeId(kind, id);
  const [stored] = useState(() => readCopy<CloseCopy>(copyId));
  const [openedOn] = useState(() => stored?.baseEtag ?? row?.etag);
  const [summary, setSummary] = useState(stored?.summary ?? '');
  const [commit, setCommit] = useState(stored?.commit ?? '');
  const [reason, setReason] = useState(stored?.reason ?? '');
  const [asking, setAsking] = useState(false);
  // The field that gets the focus back with its text, the caret behind it, as the edit form does.
  const back = stored && (kind === 'scrap' ? 'reason' : stored.summary ? 'summary' : 'commit');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const dirty = [summary, commit, reason].some((text) => text.trim() !== '');
  useUnsaved(dirty, true);
  const copy = useFormCopy<CloseCopy>(copyId, true, dirty, () => ({ title: row?.title ?? id, baseEtag: openedOn ?? '', summary, commit, reason }));
  const blank = kind === 'scrap' && reason.trim() === '';
  const workflow = useWorkflow();
  // An item in an archive status is closed: the menu offers neither Complete nor Scrap for it.
  const already = row !== undefined && workflow.status(row.status).archive;

  const send = async () => {
    if (blank || busy || already) return;
    const etag = conflict ? row?.etag : openedOn;
    if (!etag) {
      setError('This item is not in the list, so it cannot be changed here.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (kind === 'complete') await mutator.completeItem(id, etag, { summary, commit });
      else await mutator.scrapItem(id, etag, reason);
      copy.drop();
      onDone();
    } catch (failure) {
      setConflict(failure instanceof ConflictError);
      setError(failure instanceof ConflictError ? null : failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  };

  const close = () => (dirty ? setAsking(true) : onClose());
  // In place of the dialog, which keeps its text meanwhile: a dialog never stands on a dialog.
  if (asking) {
    return (
      <DiscardChangesDialog
        open
        title={row?.title ?? id}
        unanswered={busy}
        onKeep={() => setAsking(false)}
        onDiscard={() => {
          copy.drop();
          onClose();
        }}
      />
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && close()}
      title={title}
      description={row?.title}
      size="sm"
      initialFocus={back ? () => document.getElementById(formId)?.querySelector<HTMLElement>('[data-restored]') : cancel}
      footer={
        <>
          <Button ref={cancel} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form={formId} appearance="primary" disabled={blank || busy || already}>
            {conflict && !already ? `${action} anyway` : action}
          </Button>
        </>
      }
    >
      <Form id={formId} label={title} onSubmit={() => void send()}>
        {kind === 'complete' ? (
          <>
            <FormField label="Summary" hint="Added to the end of the description.">
              {({ id: field, describedBy }) => <TextField id={field} rows={4} aria-describedby={describedBy} value={summary} onValueChange={setSummary} autoFocus={back === 'summary'} caretAtEnd data-restored={back === 'summary' || undefined} />}
            </FormField>
            <FormField label="Commit" hint="A git ref such as HEAD or a SHA.">
              {({ id: field, describedBy }) => <TextField id={field} aria-describedby={describedBy} value={commit} onValueChange={setCommit} autoFocus={back === 'commit'} caretAtEnd data-restored={back === 'commit' || undefined} />}
            </FormField>
          </>
        ) : (
          <FormField label="Reason" hint="Required. Added to the end of the description.">
            {({ id: field, describedBy }) => <TextField id={field} rows={4} aria-describedby={describedBy} value={reason} onValueChange={setReason} autoFocus={back === 'reason'} caretAtEnd data-restored={back === 'reason' || undefined} />}
          </FormField>
        )}
        {(already || conflict || error) && (
          <Alert data-testid="close-alert">{already ? `This item is already ${row.status}.` : conflict ? 'This item changed on disk since you opened it.' : error}</Alert>
        )}
        {back && dirty && (
          <Text variant="meta" role="status">
            {RESTORED}
          </Text>
        )}
      </Form>
    </Dialog>
  );
}
