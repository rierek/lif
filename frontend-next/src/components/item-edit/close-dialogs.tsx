import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { mutator } from '@/lib/client';
import { ConflictError } from '@/lib/mutate';
import { useItemWrite } from '@/lib/use-item-write';

export type CloseKind = 'complete' | 'scrap';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const BUTTON = `min-h-10 rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const PRIMARY = `min-h-10 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const FIELD = `w-full rounded-md border border-border-strong bg-transparent px-3 py-2 text-sm text-text placeholder:text-text-muted ${FOCUS}`;

const COPY = {
  complete: { title: 'Complete item', action: 'Complete' },
  scrap: { title: 'Scrap item', action: 'Scrap' }
} as const;

function Field({ label, hint, children }: { label: string; hint?: string; children: (hintId: string | undefined) => ReactNode }) {
  const hintId = useId();
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-text">{label}</span>
      {children(hint ? hintId : undefined)}
      {hint && (
        <span id={hintId} className="mt-1 block text-xs text-text-muted">
          {hint}
        </span>
      )}
    </label>
  );
}

/**
 * Complete or Scrap of the open item: the person types the text, the server trims it and writes status and section (D95). The write is
 * based on the version of the item as the dialog opened. A refusal keeps the dialog and the typed text open; a conflict says so and
 * relabels the button, which sends again with the version of the row as it is by then. After a success the focus goes to `heading`:
 * the buttons that held it are gone.
 */
export function CloseDialog({ id, kind, returnTo, heading, onClose }: { id: string; kind: CloseKind; returnTo: RefObject<HTMLElement | null>; heading: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { title, action } = COPY[kind];
  const form = useId();
  const { row } = useItemWrite(id);
  const [openedOn] = useState(() => row?.etag);
  const done = useRef(false);
  const [summary, setSummary] = useState('');
  const [commit, setCommit] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blank = kind === 'scrap' && reason.trim() === '';

  async function send(event: FormEvent) {
    event.preventDefault();
    if (blank || busy) return;
    const etag = conflict ? row?.etag : openedOn;
    if (!etag) {
      setError('The item is not in the live list.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (kind === 'complete') await mutator.completeItem(id, etag, { summary, commit });
      else await mutator.scrapItem(id, etag, reason);
      done.current = true;
      onClose();
    } catch (err) {
      setConflict(err instanceof ConflictError);
      setError(err instanceof ConflictError ? null : err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      size="sm"
      // Above the drawer (z-40) that holds the buttons; the FEK dialog sets no z-index of its own. Remove with beans-abou.
      className="z-50"
      // Base UI would focus the first tabbable child of the non-tabbable heading (the title button); focus the heading itself and return false.
      finalFocus={() => {
        if (!done.current) return returnTo.current;
        heading.current?.focus();
        return false;
      }}
      footer={
        <>
          <button type="button" onClick={onClose} className={BUTTON}>
            Cancel
          </button>
          <button type="submit" form={form} disabled={blank || busy} className={PRIMARY}>
            {conflict ? `${action} anyway` : action}
          </button>
        </>
      }
    >
      <form id={form} onSubmit={send} className="flex flex-col gap-4">
        {kind === 'complete' ? (
          <>
            <Field label="Summary" hint="Added to the end of the description.">
              {(hint) => <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} aria-describedby={hint} className={FIELD} />}
            </Field>
            <Field label="Commit" hint="A git ref such as HEAD or a SHA.">
              {(hint) => <input type="text" value={commit} onChange={(e) => setCommit(e.target.value)} aria-describedby={hint} className={FIELD} />}
            </Field>
          </>
        ) : (
          <Field label="Reason">
            {() => <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} required className={FIELD} />}
          </Field>
        )}
        {(conflict || error) && (
          <p role="alert" className="text-sm text-status-danger">
            {conflict ? 'This item changed on disk since you opened it.' : error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
