import { useRef, useState } from 'react';
import { useConnectionState, useItem, useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { CloseDialog, type CloseKind } from './close-dialogs';

const BUTTON =
  'min-h-10 rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/**
 * Complete and Scrap of the open item. They show for an item in a status that is not an archive status. The store holds no archived item,
 * so a row that is not there, once the store has loaded, is archived or gone: the row stays away. Until then, and while the rows may be old
 * or the server refuses writes, the buttons are disabled and say why.
 */
export function ItemActions({ id }: { id: string }) {
  const row = useItem(id);
  const state = useConnectionState();
  const loaded = useStoreLoaded();
  const workflow = useWorkflow();
  const [open, setOpen] = useState<CloseKind | null>(null);
  const complete = useRef<HTMLButtonElement>(null);
  const scrap = useRef<HTMLButtonElement>(null);

  if (row ? workflow.status(row.status).archive : loaded) return null;
  const why = !row
    ? 'The item is not in the live list yet.'
    : state === 'stale'
      ? 'The list may be out of date. Changes wait until it is live again.'
      : state === 'read-only'
        ? 'The server does not accept changes.'
        : undefined;

  return (
    <div data-testid="item-actions" className="mb-4 flex flex-wrap gap-2">
      <button ref={complete} type="button" disabled={!!why} title={why} onClick={() => setOpen('complete')} className={BUTTON}>
        Complete
      </button>
      <button ref={scrap} type="button" disabled={!!why} title={why} onClick={() => setOpen('scrap')} className={BUTTON}>
        Scrap
      </button>
      {open && <CloseDialog id={id} kind={open} returnTo={open === 'complete' ? complete : scrap} onClose={() => setOpen(null)} />}
    </div>
  );
}
