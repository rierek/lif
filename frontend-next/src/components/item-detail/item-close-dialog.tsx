import { useId, useRef, useState } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/ui/form-field';
import { TextField } from '@/components/ui/text-field';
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
 */
export function ItemCloseDialog({ id, kind, onClose, onDone }: ItemCloseDialogProps) {
  const { title, action } = COPY[kind];
  const formId = useId();
  const row = useItem(id);
  const [openedOn] = useState(() => row?.etag);
  const [summary, setSummary] = useState('');
  const [commit, setCommit] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useUnsaved([summary, commit, reason].some((text) => text.trim() !== ''));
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
      onDone();
    } catch (failure) {
      setConflict(failure instanceof ConflictError);
      setError(failure instanceof ConflictError ? null : failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={row?.title}
      size="sm"
      initialFocus={cancel}
      footer={
        <>
          <Button ref={cancel} onClick={onClose}>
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
              {({ id: field, describedBy }) => <TextField id={field} rows={4} aria-describedby={describedBy} value={summary} onValueChange={setSummary} />}
            </FormField>
            <FormField label="Commit" hint="A git ref such as HEAD or a SHA.">
              {({ id: field, describedBy }) => <TextField id={field} aria-describedby={describedBy} value={commit} onValueChange={setCommit} />}
            </FormField>
          </>
        ) : (
          <FormField label="Reason" hint="Required. Added to the end of the description.">
            {({ id: field, describedBy }) => <TextField id={field} rows={4} aria-describedby={describedBy} value={reason} onValueChange={setReason} />}
          </FormField>
        )}
        {(already || conflict || error) && (
          <Alert data-testid="close-alert">{already ? `This item is already ${row.status}.` : conflict ? 'This item changed on disk since you opened it.' : error}</Alert>
        )}
      </Form>
    </Dialog>
  );
}
