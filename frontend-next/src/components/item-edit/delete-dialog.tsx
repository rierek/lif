import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Dialog } from '@/components/dialog/dialog';
import { ItemDeleteInfoDocument, type ItemDeleteInfoQuery } from '@/graphql/generated';
import { client, mutator } from '@/lib/client';
import { ConflictError } from '@/lib/mutate';
import { showTrashed } from '@/lib/trash-notice';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const BUTTON = `min-h-10 rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const PRIMARY = `min-h-10 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

type Info = NonNullable<ItemDeleteInfoQuery['item']>;

/** What a link means for the item that is deleted: the linking item holds the link in `kind`. */
const KIND_WORDS: Record<string, string> = { parent: 'child', blocking: 'blocks this', blocked_by: 'blocked by this' };

async function loadInfo(id: string): Promise<Info> {
  // Never cached: the etag must be the one of the file now, and the links may have changed.
  const result = await client.query(ItemDeleteInfoDocument, { id }, { requestPolicy: 'network-only' }).toPromise();
  if (result.error) throw new Error(result.error.graphQLErrors[0]?.message ?? result.error.message);
  if (!result.data?.item) throw new Error('The item is not there any more.');
  return result.data.item;
}

/**
 * Delete of the open item. It asks the server once for what the delete changes (links, attachments) and for the etag, names it, and
 * sends `deleteItem` with that etag: the item moves into the trash. A conflict keeps the dialog, says so and asks the server again.
 * `onDeleted` runs after a success; the dialog is closed by then and the focus is the caller's to place.
 */
export function DeleteDialog({ id, returnTo, onClose, onDeleted }: { id: string; returnTo: RefObject<HTMLElement | null>; onClose: () => void; onDeleted: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [asked, setAsked] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const summary = useId();

  useEffect(() => {
    let current = true;
    loadInfo(id).then(
      (loaded) => current && setInfo(loaded),
      (err: unknown) => current && setError(err instanceof Error ? err.message : String(err))
    );
    return () => {
      current = false;
    };
  }, [id, asked]);

  async function confirm() {
    if (!info || busy) return;
    setBusy(true);
    setConflict(false);
    setError(null);
    try {
      await mutator.deleteItem(id, info.etag);
      done.current = true;
      showTrashed({ id, title: info.title });
      onClose();
      onDeleted();
    } catch (err) {
      if (err instanceof ConflictError) {
        setConflict(true);
        setInfo(null);
        setAsked((n) => n + 1);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Delete item"
      size="sm"
      initialFocus={cancel}
      // After a delete the item is gone and the drawer closes: the page puts the focus back on the list.
      finalFocus={() => (done.current ? false : returnTo.current)}
      footer={
        <>
          <button ref={cancel} type="button" onClick={onClose} className={BUTTON}>
            Cancel
          </button>
          <button type="button" onClick={confirm} disabled={!info || busy} className={PRIMARY}>
            Move to trash
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm" aria-describedby={summary}>
        {!info && !error && (
          <p role="status" data-testid="delete-loading" className="text-text-muted">
            Loading what this delete changes…
          </p>
        )}
        {info && (
          <>
            <dl data-testid="delete-item" className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt className="text-text-muted">Title</dt>
              <dd className="font-medium break-words">{info.title}</dd>
              <dt className="text-text-muted">ID</dt>
              <dd className="font-mono break-all">{info.id}</dd>
              <dt className="text-text-muted">File</dt>
              <dd className="font-mono break-all">{info.path}</dd>
            </dl>
            {info.incomingLinks.length > 0 && (
              <section>
                <h3 className="font-medium">Items that link to it</h3>
                <ul data-testid="delete-links" className="mt-1 list-disc pl-5">
                  {info.incomingLinks.map((l) => (
                    <li key={`${l.kind}:${l.item.id}`}>
                      {l.item.title} <span className="font-mono text-text-muted">{l.item.id}</span>, {KIND_WORDS[l.kind] ?? l.kind}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">The links are removed from these items; children lose their parent. The links come back when the item is restored.</p>
              </section>
            )}
            {info.attachments.length > 0 && (
              <section>
                <h3 className="font-medium">Attachments</h3>
                <ul data-testid="delete-attachments" className="mt-1 list-disc pl-5">
                  {info.attachments.map((name) => (
                    <li key={name} className="break-all">
                      {name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <p id={summary}>The item and its attachments move to the trash; you can restore them there.</p>
          </>
        )}
        {(conflict || error) && (
          <p role="alert" data-testid="delete-alert" className="text-status-danger">
            {conflict ? 'This item changed on disk. Check the list again before you delete.' : error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
