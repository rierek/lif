import { useId, useRef, useState, type RefObject } from 'react';
import { useItemWrite } from '@/lib/use-item-write';
import { useStoreLoaded } from '@/lib/use-items';
import { useWorkflow } from '@/lib/workflow';
import { CloseDialog, type CloseKind } from './close-dialogs';
import { DeleteDialog } from './delete-dialog';
import { disabledText, type OffReason } from './write-notice';

const BUTTON =
  'min-h-10 rounded-md border border-border-strong px-3 py-1.5 text-sm text-text hover:bg-inset aria-disabled:cursor-not-allowed aria-disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

/**
 * Complete, Scrap and Delete of the open item. They show for an item in a status that is not an archive status. The store holds no archived item,
 * so a row that is not there, once the store has loaded, is archived or gone: the row stays away. Until then, and while the rows may be old,
 * the server refuses writes, the item is in conflict or a save of it runs, the buttons stay in the tab order, do nothing and say why.
 * `heading` is where the focus goes after a Complete or Scrap: the buttons are gone by then. After a Delete `onDeleted` closes the drawer.
 */
export function ItemActions({ id, heading, onDeleted }: { id: string; heading: RefObject<HTMLElement | null>; onDeleted: () => void }) {
  const { row, view, disabledReason } = useItemWrite(id);
  const loaded = useStoreLoaded();
  const workflow = useWorkflow();
  const [open, setOpen] = useState<CloseKind | 'delete' | null>(null);
  const complete = useRef<HTMLButtonElement>(null);
  const scrap = useRef<HTMLButtonElement>(null);
  const del = useRef<HTMLButtonElement>(null);
  const note = useId();

  if (row ? workflow.status(row.status).archive : loaded) return null;
  const reason: OffReason | null = disabledReason ?? (view.state === 'saving' ? 'saving' : null);
  const why = disabledText(reason);
  const button = (kind: CloseKind | 'delete', ref: RefObject<HTMLButtonElement | null>, label: string) => (
    <button
      ref={ref}
      type="button"
      aria-disabled={why ? true : undefined}
      aria-describedby={why ? note : undefined}
      title={why ?? undefined}
      onClick={() => !why && setOpen(kind)}
      className={BUTTON}
    >
      {label}
    </button>
  );

  return (
    <div data-testid="item-actions" className="mb-4 flex flex-wrap gap-2">
      {button('complete', complete, 'Complete')}
      {button('scrap', scrap, 'Scrap')}
      {button('delete', del, 'Delete')}
      {why && (
        <span id={note} className="sr-only">
          {why}
        </span>
      )}
      {(open === 'complete' || open === 'scrap') && (
        <CloseDialog id={id} kind={open} returnTo={open === 'complete' ? complete : scrap} heading={heading} onClose={() => setOpen(null)} />
      )}
      {open === 'delete' && <DeleteDialog id={id} returnTo={del} onClose={() => setOpen(null)} onDeleted={onDeleted} />}
    </div>
  );
}
